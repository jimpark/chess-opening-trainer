//! Stockfish linked into the app (engine/bridge.cpp). Commands go in with [`send`]; [`run`]
//! runs the engine on the calling thread and passes each output line to a callback.

use std::ffi::{c_char, c_void};

unsafe extern "C" {
    fn sf_send(line: *const c_char, len: usize);
    fn sf_run(cb: extern "C" fn(*const c_char, usize, *mut c_void), ctx: *mut c_void);
}

/// Queues one UCI command. Commands sent before [`run`] starts wait for it.
pub fn send(line: &str) {
    // SAFETY: sf_send copies `len` bytes from `line` before returning.
    unsafe { sf_send(line.as_ptr().cast(), line.len()) }
}

/// Runs the engine until it reads `quit`, calling `on_line` with each output line from
/// Stockfish's threads. Only one engine may run at a time.
pub fn run<F: FnMut(&str) + Send>(mut on_line: F) {
    extern "C" fn trampoline<F: FnMut(&str)>(line: *const c_char, len: usize, ctx: *mut c_void) {
        // SAFETY: ctx is the `&mut F` passed to sf_run below, which outlives the call, and
        // bridge.cpp calls this under its output lock, so never concurrently. `line` points
        // to `len` bytes that live for the duration of the call.
        let (f, bytes) = unsafe {
            (
                &mut *ctx.cast::<F>(),
                std::slice::from_raw_parts(line.cast::<u8>(), len),
            )
        };
        f(String::from_utf8_lossy(bytes).trim_end());
    }
    // SAFETY: on_line lives until sf_run returns, after which bridge.cpp no longer calls it.
    unsafe { sf_run(trampoline::<F>, (&mut on_line as *mut F).cast()) }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;
    use std::time::Duration;

    /// Starts an engine thread and returns a receiver for its output lines.
    fn start() -> (std::thread::JoinHandle<()>, mpsc::Receiver<String>) {
        let (tx, rx) = mpsc::channel::<String>();
        let engine = std::thread::Builder::new()
            .stack_size(8 << 20)
            .spawn(move || {
                super::run(|line| {
                    let _ = tx.send(line.to_string());
                })
            })
            .unwrap();
        (engine, rx)
    }

    /// Lines up to and including the first that starts with `prefix`.
    fn read_until(rx: &mpsc::Receiver<String>, prefix: &str) -> Vec<String> {
        let mut lines = Vec::new();
        loop {
            let line = rx
                .recv_timeout(Duration::from_secs(30))
                .expect("engine output");
            let done = line.starts_with(prefix);
            lines.push(line);
            if done {
                return lines;
            }
        }
    }

    // One test: the engine is process-wide, so two tests running in parallel would share it.
    #[test]
    fn searches_with_the_embedded_network_and_restarts() {
        let (engine, rx) = start();
        super::send("uci");
        read_until(&rx, "uciok");
        super::send("position startpos moves e2e4");
        super::send("go depth 10");
        let lines = read_until(&rx, "bestmove");
        assert!(
            lines
                .iter()
                .any(|l| l.contains("NNUE evaluation using nn-1a298aa575a0.nnue")),
            "{lines:#?}"
        );
        super::send("quit");
        engine.join().unwrap();

        let (engine, rx) = start();
        super::send("isready");
        read_until(&rx, "readyok");
        super::send("quit");
        engine.join().unwrap();
    }
}
