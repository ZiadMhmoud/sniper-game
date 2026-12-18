#![allow(dead_code)] // the whole wire format is declared up front; the match loop starts using it in step 3
//! The wire format shared with the browser. Generated from packages/protocol/proto at build time.
pub const PROTOCOL_VERSION: u32 = 1;

include!(concat!(env!("OUT_DIR"), "/sniper.v1.rs"));

#[cfg(test)]
mod tests {
    use super::*;
    use prost::Message;

    #[test]
    fn client_input_round_trips() {
        let msg = ClientMsg {
            body: Some(client_msg::Body::Input(Input { seq: 7, move_x: 1.0, move_z: -1.0, yaw: 0.5, pitch: 0.0, crouch: false, jump: true, scoped: false })),
        };
        let bytes = msg.encode_to_vec();
        let back = ClientMsg::decode(bytes.as_slice()).unwrap();
        assert_eq!(back, msg);
    }

    #[test]
    fn garbage_is_an_error_not_a_panic() {
        assert!(ClientMsg::decode(&[0xff, 0xff, 0xff, 0xff][..]).is_err());
    }
}
