fn main() {
    println!("cargo:rerun-if-changed=cpp/otp.cpp");
    println!("cargo:rerun-if-changed=cpp/otp.h");
    cc::Build::new()
        .cpp(true)
        .file("cpp/otp.cpp")
        .flag_if_supported("-std=c++17")
        .flag_if_supported("-O2")
        .warnings(true)
        .compile("kale_otp");
}
