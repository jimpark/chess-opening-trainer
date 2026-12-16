// Runs Stockfish inside the app process. Stockfish reads UCI commands from std::cin and
// writes to std::cout; this file points both at in-memory buffers, so commands come from
// sf_send() and each output line goes to the callback given to sf_run().
//
// One engine at a time: Stockfish keeps state in globals, and std::cin and std::cout are
// process-wide.

#include <condition_variable>
#include <cstddef>
#include <iostream>
#include <memory>
#include <mutex>
#include <streambuf>
#include <string>

#include "attacks.h"
#include "misc.h"
#include "position.h"
#include "tune.h"
#include "uci.h"

namespace {

using LineCallback = void (*)(const char* line, std::size_t len, void* ctx);

// Input: lines queued by sf_send(). underflow() blocks until a line arrives.
class InputBuf: public std::streambuf {
   public:
    void push(const char* data, std::size_t len) {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            pending_.append(data, len);
            pending_.push_back('\n');
        }
        ready_.notify_one();
    }

    // Drops queued input. Called when an engine stops, so the next one starts clean.
    void reset() {
        std::lock_guard<std::mutex> lock(mutex_);
        pending_.clear();
        current_.clear();
        setg(nullptr, nullptr, nullptr);
    }

   protected:
    int_type underflow() override {
        std::unique_lock<std::mutex> lock(mutex_);
        ready_.wait(lock, [this] { return !pending_.empty(); });
        current_.swap(pending_);
        pending_.clear();
        setg(current_.data(), current_.data(), current_.data() + current_.size());
        return traits_type::to_int_type(*gptr());
    }

   private:
    std::mutex              mutex_;
    std::condition_variable ready_;
    std::string             pending_;
    std::string             current_;
};

// Output: collects characters and passes each complete line to the callback.
class OutputBuf: public std::streambuf {
   public:
    void set_callback(LineCallback cb, void* ctx) {
        std::lock_guard<std::mutex> lock(mutex_);
        cb_  = cb;
        ctx_ = ctx;
        line_.clear();
    }

   protected:
    int_type overflow(int_type ch) override {
        if (traits_type::eq_int_type(ch, traits_type::eof()))
            return traits_type::not_eof(ch);
        std::lock_guard<std::mutex> lock(mutex_);
        put(traits_type::to_char_type(ch));
        return ch;
    }

    std::streamsize xsputn(const char* s, std::streamsize n) override {
        std::lock_guard<std::mutex> lock(mutex_);
        for (std::streamsize i = 0; i < n; ++i)
            put(s[i]);
        return n;
    }

   private:
    void put(char c) {
        if (c != '\n')
        {
            line_.push_back(c);
            return;
        }
        if (cb_)
            cb_(line_.data(), line_.size(), ctx_);
        line_.clear();
    }

    std::mutex   mutex_;
    LineCallback cb_  = nullptr;
    void*        ctx_ = nullptr;
    std::string  line_;
};

InputBuf  input;
OutputBuf output;

}  // namespace

extern "C" {

// Queues one UCI command. Safe to call from any thread, before or during sf_run().
void sf_send(const char* line, std::size_t len) { input.push(line, len); }

// Runs the engine's UCI loop on the calling thread until it reads "quit".
void sf_run(LineCallback cb, void* ctx) {
    using namespace Stockfish;

    output.set_callback(cb, ctx);
    std::streambuf* old_in  = std::cin.rdbuf(&input);
    std::streambuf* old_out = std::cout.rdbuf(&output);

    // The body of Stockfish's main() in main.cpp, which is not compiled.
    std::cout << engine_info() << std::endl;
    Attacks::init();
    Position::init();
    char  name[] = "stockfish";
    char* argv[] = {name, nullptr};
    {
        auto uci = std::make_unique<UCIEngine>(CommandLine(1, argv));
        Tune::init(uci->engine_options());
        uci->loop();
    }

    std::cin.rdbuf(old_in);
    std::cout.rdbuf(old_out);
    std::cin.clear();
    input.reset();
    output.set_callback(nullptr, nullptr);
}
}
