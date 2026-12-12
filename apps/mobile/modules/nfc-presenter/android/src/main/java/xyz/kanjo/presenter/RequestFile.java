package xyz.kanjo.presenter;

import java.util.Arrays;

/** One read-only NFC Forum Type 4 NDEF file. Only the public HTTPS request link is encoded. */
final class RequestFile {
    private static final byte[] AID = {(byte) 0xd2, 0x76, 0, 0, (byte) 0x85, 1};
    // CC length, mapping version, max read/write sizes, file control TLV, E104, 256 bytes, read-only.
    private static final byte[] CAPABILITY = {
        0, 15, 0x20, 0, (byte) 0xff, 0, (byte) 0xff, 4, 6, (byte) 0xe1, 4, 1, 0, 0, (byte) 0xff
    };
    private final byte[] ndef;
    private byte[] selected;
    private boolean active;

    RequestFile(byte[] message) {
        if (message.length < 1 || message.length > 254) throw new IllegalArgumentException();
        ndef = new byte[message.length + 2];
        ndef[1] = (byte) message.length;
        System.arraycopy(message, 0, ndef, 2, message.length);
    }

    static byte[] status(int code) {
        return new byte[] {(byte) (code >> 8), (byte) code};
    }

    void reset() {
        active = false;
        selected = null;
    }

    byte[] answer(byte[] cmd) {
        if (cmd == null || cmd.length < 5) return status(0x6700);
        if (cmd[0] != 0) return status(0x6e00);
        int instruction = cmd[1] & 255, p1 = cmd[2] & 255, p2 = cmd[3] & 255, len = cmd[4] & 255;
        if (instruction == 0xa4) {
            selected = null;
            if (p1 == 4) active = false;
            if (cmd.length != 5 + len && cmd.length != 6 + len) return status(0x6700);
            if (p1 == 4 && len == 7 && (p2 == 0 || p2 == 12)) {
                if (!Arrays.equals(AID, Arrays.copyOfRange(cmd, 5, 11))
                        || (cmd[11] != 1 && cmd[11] != 0)) return status(0x6a82);
                active = true;
                return status(0x9000);
            }
            if (!active || p1 != 0 || (p2 != 0 && p2 != 12) || len != 2) return status(0x6a86);
            if (cmd[5] != (byte) 0xe1) return status(0x6a82);
            if (cmd[6] == 3) selected = CAPABILITY;
            else if (cmd[6] == 4) selected = ndef;
            else return status(0x6a82);
            return status(0x9000);
        }
        if (instruction != 0xb0) return status(0x6d00);
        if (cmd.length != 5) return status(0x6700);
        if (!active || selected == null) return status(0x6986);
        int offset = (p1 << 8) | p2;
        if (offset >= selected.length) return status(0x6b00);
        int count = Math.min(len == 0 ? 256 : len, selected.length - offset);
        byte[] answer = new byte[count + 2];
        System.arraycopy(selected, offset, answer, 0, count);
        answer[count] = (byte) 0x90;
        return answer;
    }
}
