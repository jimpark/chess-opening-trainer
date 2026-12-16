use tauri::{AppHandle, RunEvent, State};

#[cfg(not(windows))]
mod stockfish;

/// Writes one UCI command to Stockfish, starting the engine if it is not running.
/// Engine output arrives as `engine-line` events, one per line, and `engine-exit` when it stops.
#[tauri::command]
fn engine_send(app: AppHandle, engine: State<engine::Engine>, line: String) -> Result<(), String> {
    engine.send(&app, &line)
}

/// Stockfish linked into the app, running on its own thread.
#[cfg(not(windows))]
mod engine {
    use std::sync::Mutex;
    use std::thread::JoinHandle;

    use tauri::{AppHandle, Emitter, Manager};

    use crate::stockfish;

    #[derive(Default)]
    pub struct Engine(Mutex<Option<JoinHandle<()>>>);

    impl Engine {
        pub fn send(&self, app: &AppHandle, line: &str) -> Result<(), String> {
            let mut thread = self.0.lock().map_err(|e| e.to_string())?;
            if thread.is_none() {
                *thread = Some(start(app)?);
            }
            stockfish::send(line);
            Ok(())
        }

        /// Stops the engine and waits for its threads, so none is searching while the
        /// process exits.
        pub fn shutdown(&self) {
            let thread = self.0.lock().ok().and_then(|mut t| t.take());
            if let Some(thread) = thread {
                stockfish::send("quit");
                let _ = thread.join();
            }
        }
    }

    fn start(app: &AppHandle) -> Result<JoinHandle<()>, String> {
        let app = app.clone();
        std::thread::Builder::new()
            .name("stockfish".into())
            // Stockfish's main() thread normally has the process's 8 MB main stack.
            .stack_size(8 << 20)
            .spawn(move || {
                stockfish::run(|line| {
                    let _ = app.emit("engine-line", line);
                });
                if let Ok(mut thread) = app.state::<Engine>().0.lock() {
                    *thread = None;
                }
                let _ = app.emit("engine-exit", ());
            })
            .map_err(|e| e.to_string())
    }
}

/// Stockfish as a sidecar process: Stockfish's network embedding does not work with MSVC.
#[cfg(windows)]
mod engine {
    use std::sync::Mutex;

    use tauri::{AppHandle, Emitter, Manager};
    use tauri_plugin_shell::ShellExt;
    use tauri_plugin_shell::process::{CommandChild, CommandEvent};

    #[derive(Default)]
    pub struct Engine(Mutex<Option<CommandChild>>);

    impl Engine {
        pub fn send(&self, app: &AppHandle, line: &str) -> Result<(), String> {
            let mut child = self.0.lock().map_err(|e| e.to_string())?;
            if child.is_none() {
                *child = Some(spawn(app)?);
            }
            child
                .as_mut()
                .expect("engine started above")
                .write(format!("{line}\n").as_bytes())
                .map_err(|e| e.to_string())
        }

        pub fn shutdown(&self) {
            if let Ok(mut child) = self.0.lock()
                && let Some(child) = child.take()
            {
                let _ = child.kill();
            }
        }
    }

    fn spawn(app: &AppHandle) -> Result<CommandChild, String> {
        let (mut rx, child) = app
            .shell()
            .sidecar("stockfish")
            .map_err(|e| e.to_string())?
            .spawn()
            .map_err(|e| e.to_string())?;

        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            while let Some(event) = rx.recv().await {
                match event {
                    CommandEvent::Stdout(bytes) => {
                        let line = String::from_utf8_lossy(&bytes).trim_end().to_string();
                        let _ = app.emit("engine-line", line);
                    }
                    CommandEvent::Terminated(_) => {
                        if let Ok(mut child) = app.state::<Engine>().0.lock() {
                            *child = None;
                        }
                        let _ = app.emit("engine-exit", ());
                        break;
                    }
                    _ => {}
                }
            }
        });
        Ok(child)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_shell::init());
    builder
        .plugin(tauri_plugin_sql::Builder::new().build())
        .manage(engine::Engine::default())
        .invoke_handler(tauri::generate_handler![engine_send])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                use tauri::Manager;
                app.state::<engine::Engine>().shutdown();
            }
        });
}
