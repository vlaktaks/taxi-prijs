#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if matches!(
        std::env::args().nth(1).as_deref(),
        Some("--version" | "-v" | "version")
    ) {
        println!("taxi-prijs {}", env!("CARGO_PKG_VERSION"));
        return;
    }

    taxi_prijs_lib::run();
}
