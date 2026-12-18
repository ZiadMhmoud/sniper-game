// Generates the Rust side of the wire format from the shared .proto (the TypeScript side comes from `pnpm gen`).
fn main() {
    let proto_dir = "../../packages/protocol/proto";
    println!("cargo:rerun-if-changed={proto_dir}");
    let mut config = prost_build::Config::new();
    config.protoc_executable(protoc_bin_vendored::protoc_bin_path().expect("bundled protoc"));
    config
        .compile_protos(&[format!("{proto_dir}/sniper/v1/game.proto")], &[proto_dir])
        .expect("compile game.proto");
}
