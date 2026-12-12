fn main() {
    println!("cargo:rerun-if-changed=src/folders/pages.m");
    cc::Build::new()
        .file("src/folders/pages.m")
        .flag("-fobjc-arc")
        .compile("manywise_pages");
    for framework in ["PDFKit", "ImageIO", "AppKit"] {
        println!("cargo:rustc-link-lib=framework={framework}");
    }
    tauri_build::build()
}
