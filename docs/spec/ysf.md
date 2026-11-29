<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (c) 2026 The RadioFoundry Authors -->

# System Fusion (YSF)

Yaesu System Fusion digital voice and data on the air interface ([air-interface.md](air-interface.md)), from Yaesu's
published standard "Amateur Radio Digital Standards", revision 1.02 (2015-07-29), "the standard" below; section
numbers are its own. Switch: `CONFIG_YSF` (planned; [build-config.md](../build-config.md)). Which radios could carry
it: [feature-matrix.md](../feature-matrix.md).

State:

| Part | State |
|---|---|
| This spec | written from the standard; the open points are in 9 |
| Frame codec, receive, transmit, voice, radio core, codeplug | not written |

## 1. On air

| Item | Value | Standard |
|---|---|---|
| Modulation | C4FM, 4800 symbols/s, 2 bits a symbol (9600 bit/s) | 3.1, 3.2 |
| Pulse | root raised cosine, roll-off 0.2, on transmit and on receive | 3.2 (3), (4) |
| Symbol map | dibit 00 = +1, 01 = +3, 10 = -1, 11 = -3, first bit of the dibit the first bit of the format | 3.2 (2), table 3-1 |
| Deviation, wide | +-900 Hz inner, +-2700 Hz outer | table 3-1 |
| Deviation, narrow | +-450 Hz inner, +-1350 Hz outer | table 3-1 |
| Peak deviation | under +-4950 Hz | 3.3 (8) |
| Rate tolerance | +-5 ppm | 3.3 (7) |
| Modulation accuracy | 10 % or less | 3.3 (9) |
| Reference sensitivity | BER 1e-2 at 0.0 dBuV or below (PN 511) | 3.4 (1) |
| Frame | 960 bits, 100 ms; the same length for every frame type | 3.1 (8), 4.1 |

The FICH's Dev bit (3) says which deviation the sender used. The symbol map is the same as P25's ([p25.md](p25.md) 1),
at 1.5 times P25's deviation in wide.

## 2. Transmission and frames

A transmission is one or more HC (header) frames, then CC (communication) frames, then one TC (terminator) frame.
The standard recommends one HC (N0 = 1, 4.6). Every frame opens with the same two fields:

| Bits | Field | |
|---|---|---|
| 40 | FS, frame sync | `D471C9634D`, 20 symbols, first bit first (4.2.1 (3)) |
| 200 | FICH, frame information | 32 bits of data, coded (3, 7.1) |
| 720 | payload | by frame type and data type (4 to 6) |

A receiver takes sync after one FS (N1 = 1) and drops it after four FS missed in a row (N2 = 4, 4.7). When the HC is
missed, it joins at the next CC by its own FS (4.6 (2)).

## 3. FICH

32 bits, bit 31 first (figure 4-9, table 4-1):

| Bits | Field | Values |
|---|---|---|
| 31-30 | FI, frame type | 0 HC, 1 CC, 2 TC, 3 test |
| 29-28 | CS, callsign type | 2: callsigns 1, 2 and 3 (CSD1 to CSD3); others reserved. Fixed at 2 |
| 27-26 | CM, call mode | 0 group/CQ, 1 radio ID, 3 individual; 2 reserved |
| 25-24 | BN, block number | Data FR blocks (6.3) |
| 23-22 | BT, block total | Data FR blocks, the count less one |
| 21-19 | FN, frame number | the frame's place in the rolling pattern, 0 to 7 |
| 18-16 | FT, frame total | the pattern's length less one (tables 4-3 to 4-5) |
| 15 | reserved | 0 |
| 14 | Dev | 0 wide, 1 narrow (1) |
| 13-11 | MR, message routing | 0 direct, 1 downlink with the uplink idle, 2 downlink with the uplink busy; others reserved |
| 10 | VoIP | 0 local, 1 through the Internet |
| 9-8 | DT, data type | 0 V/D type 1, 1 Data FR, 2 V/D type 2, 3 Voice FR |
| 7 | SQL type | 0 the squelch code is used, 1 not |
| 6-0 | SC, squelch code | 0 none, 1 to 126 a code, 127 break-out |

Field names in the standard's table give each field's width as "byte length"; the figure and the 32-bit total show
they are bits. "Radio ID mode" (CM = 1) puts the IDs of 4.2.1 (5) in the Dest field.

## 4. V/D type 1 (DT = 0)

Voice with data, half-rate voice at full error protection (4.2.1).

**HC and TC** (figure 4-7): FS, FICH, then ten 72-bit pieces in the order DCH-1(0), DCH-2(0), DCH-1(1), DCH-2(1), ...
DCH-1(4), DCH-2(4). DCH-1 is one coded DCH unit (7.2, 360 bits) carrying CSD1; DCH-2 one carrying CSD2. The HC and TC
of every data type are the same (4.2.2 (1), 4.3 (1), 4.4 (1)); FI tells them apart.

**CC** (figure 4-8): FS, FICH, then DCH(0), VCH(0), DCH(1), VCH(1), ... DCH(4), VCH(4), each 72 bits. The five DCH
pieces are one coded unit (360 bits, 160 data bits); the five VCH are five 20 ms voice frames (8).

**Rolling DCH** (table 4-3): each CC carries one 20-byte block, chosen by FN:

| FT | FN 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | Data |
|---|---|---|---|---|---|---|---|---|---|
| 2 | CSD1 | CSD2 | CSD3 | | | | | | none |
| 3 | CSD1 | CSD2 | CSD3 | DT1 | | | | | 1-20 bytes |
| 4 | ... | | | DT1 | DT2 | | | | 21-40 bytes |
| 7 | ... | | | DT1 | DT2 | DT3 | DT4 | DT5 | 81-100 bytes |

FT 5 and 6 follow the same rule. The pattern repeats for the whole transmission, so a late receiver finds the
callsigns within FT + 1 frames.

## 5. V/D type 2 (DT = 2)

Voice with data, voice protected more and data less (4.2.2). HC and TC as in 4.

**CC** (figure 4-12): FS, FICH, then five times DCH(n) 40, VCH(n) 72, VeCH(n) 32. The five DCH pieces are one coded
unit of 200 bits (80 data bits, 7.2); each VCH + VeCH (104 bits) is one 20 ms voice frame (8.2).

**Rolling DCH** (table 4-4): each CC carries one 10-byte block:

| FT | FN 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | Data |
|---|---|---|---|---|---|---|---|---|---|
| 5 | Dest | Src | Down | Up | Rem1 + Rem2 | Rem3 + Rem4 | | | none |
| 6 | as 5 | | | | | | DT1 | | 1-10 bytes |
| 7 | as 5 | | | | | | DT1 | DT2 | 11-20 bytes |

A sender may switch between type 1 and type 2 within a transmission when its data grows or shrinks, after at least one
whole rolling pattern (4.2.3).

## 6. Data FR (DT = 1) and Voice FR (DT = 3)

### 6.1 Data FR

Data only (4.3). HC and TC as in 4. CC: FS, FICH, then DCH-1(0), DCH-2(0) ... DCH-2(4), two coded units of 360 bits,
40 bytes of data a frame. Nothing is repeated (table 4-5): FN 0 carries CSD1 and CSD2, FN 1 CSD3 and DT1, then DT2
onward two blocks a frame, up to DT13 (260 bytes) at FT 7.

### 6.2 Voice FR

Full-rate voice, no data (4.4). HC and TC as in 4.

| Frame | Layout |
|---|---|
| CC0, the first CC after the HC, FT 1, FN 0 ("sub-header") | FS, FICH, DCH(0) to DCH(4) (one 360-bit unit, CSD3), 72 bits reserved, VCH(3), VCH(4) (144 bits each) |
| CC after it | FS, FICH, VCH(0) to VCH(4), 144 bits each (8.3) |

CSD3 is sent only in CC0: a receiver that misses the HC and CC0 never gets the callsigns. CC0 carries the last two of
its five voice frames only.

### 6.3 Blocks (Data FR)

A transmission carries up to four blocks of eight CC each (BT 0 to 3, BN counting them; figures 4-16 to 4-19), 1040
bytes in all, 3.4 s at most.

## 7. Error coding

The standard draws its coders bit by bit; the descriptions below are of the operations.

### 7.1 FICH (4.5 (1), figure 4-26)

1. 32 data bits, a CRC-16 after them: 48 bits.
2. Four 12-bit pieces, first to last, each coded extended Golay (24, 12, 8) (appendix A): 96 bits.
3. Four zero tail bits: 100 bits.
4. Convolutional code (7.4): 200 bits.
5. 100 dibits written row by row into 20 rows of 5, read column by column: on air dibit 0, 5, 10, ... 95, 1, 6, ...
   99.

### 7.2 DCH (4.5 (2), figures 4-30, 4-31)

| Step | 360-bit unit (V/D type 1, HC, TC, Data FR) | 200-bit unit (V/D type 2 CC) |
|---|---|---|
| Data | 160 bits (20 bytes) | 80 bits (10 bytes) |
| Whitening | the data XORed with the PN sequence (7.5), restarted for each unit | the same |
| CRC-16 after it | 176 bits | 96 bits |
| Tail | four zero bits: 180 | 100 |
| Convolutional code (7.4) | 360 bits | 200 bits |
| Interleave, dibits written row by row, read column by column | 20 rows of 9 dibits: on air 0, 9, 18, ... | 20 rows of 5 dibits, as the FICH |

The standard's procedure figure (4-27) lists whitening before the CRC, so the CRC covers the whitened bits.

### 7.3 CRC-16

Polynomial x^16 + x^12 + x^5 + 1, register zero at the start, the 16 bits inverted at the end (figures 4-25, 4-29).

### 7.4 Convolutional code (appendix B)

Rate 1/2, constraint length 5, register zero at the start. G1 = x^4 + x^3 + 1, G2 = x^4 + x^2 + x + 1; each input
bit gives the G1 bit, then the G2 bit. The four tail bits return the register to zero, so a receiver's Viterbi ends in
state 0.

### 7.5 Whitening

A 9-bit PN generator (the standard's "PN (9, 5)", figure 4-28). The register S08 ... S00 shifts toward S00; the output
is S00, and S00 XOR S04 enters at S08. It is loaded with S08 to S00 = `1 1 1 0 0 1 0 0 1` at the start of each unit,
so the first output bit is 1. Each output bit is XORed with one data bit, first to first.

### 7.6 Extended Golay (24, 12, 8) (appendix A)

Systematic: 12 data bits d11 (first) to d0, then 12 parity bits p11 to p0 from the generator matrix in appendix A.
The parity half of the matrix's rows, d11 first, in hex: `C75`, `63B`, `F68`, `7B4`, `3DA`, `D99`, `6CD`, `367`,
`DC6`, `A97`, `93E`, `8EB`. Minimum distance 8: three errors corrected, four detected.

## 8. Voice

Every voice frame is 20 ms; a CC carries five (100 ms).

### 8.1 V/D type 1: half rate, 72 bits

AMBE+2 Enhanced Half-Rate at 3600 bit/s: 49 voice bits and 23 bits of the vocoder's own error protection, 72 bits a
frame (4.2.1 (7)). This is the 72-bit frame DMR carries ([dmr-voice.md](dmr-voice.md)), so it goes to the board's
vocoder as DMR's does. No further coding in the frame. The bit order within the 72 bits is open (9).

### 8.2 V/D type 2: half rate, 104 bits

Only the 49 voice bits are sent, with a stronger code of the standard's own instead of the vocoder's (4.5 (3),
figure 4-32):

1. The 49 bits as two blocks: the first 27 and the last 22.
2. Each of the 27 bits sent three times in a row (81 bits); the 22 bits once after them (103); one zero bit (104).
3. Whitened as a DCH unit (7.5), the generator loaded again for the frame.
4. Written row by row into 4 rows of 26 bits, read column by column: on air bits 0, 26, 52, 78, 1, 27, ...
5. The first 72 bits on air are the VCH, the last 32 the VeCH.

The receiver takes each of the 27 bits by a vote of its three copies and gives the vocoder the 49 bits without its
FEC (a decoder entry that takes the 49 bits, as the hosted codec's does, [codec-placement.md](codec-placement.md)).
The 27 are the vocoder's most important bits only if its 49-bit order puts them first (9).

### 8.3 Voice FR: full rate, 144 bits

AMBE+2 Enhanced Full-Rate at 7200 bit/s: 88 voice bits and 56 bits of error protection, 144 bits a frame (4.4 (7)).
That is the size of P25 Phase 1's full-rate frame (88 information bits, [p25.md](p25.md) 5), whose decoder and encoder
are this tree's own (`core/mbe`). The bit order and the FEC layout within the 144 bits are open (9).

## 9. Open points

The standard leaves these out; each is settled from recordings of radios of other makes (Yaesu radios, a Fusion
repeater) and recorded here with the evidence.

| Point | Question | Plan |
|---|---|---|
| Half-rate bit order | the order of the 72 bits in 8.1 (the vocoder's own, DMR's air order, or another), and of the 49 bits in 8.2 | try the candidates against a recorded V/D call: the one whose Golay words check is it |
| Full-rate layout | how the 88 + 56 bits of 8.3 sit in 144 (P25's interleave and code, or the vocoder's own order) | the same test on a Voice FR recording |
| CRC placement and bit order | the CRC's bit order after the data, and whether it is the whitened or the clear data's | the candidate that checks on recorded FICH and DCH |
| CSD text | padding and character set of the 10-byte callsigns and 5-byte IDs | spaces (`0x20`) when empty (4.2.1 (1)); the rest from recordings |
| CC0 reserved field | the 72 bits between DCH(4) and VCH(3) in 6.2 | send zeros; ignore on receive |
| DT blocks | the layout of the text data (DT1 ...) | not needed for voice; later |
| Receiver filter | the standard draws a raised cosine for both ends | the root raised cosine of every 4FSK profile here |

## 10. Tests

Planned: host tests of each coder against the standard's own rules (Golay distance, the CRC on known data, the
convolutional code's Viterbi round trip through errors, each interleave), whole frames encoded and decoded through
noise, calls through two engines, and the open points of 9 against recordings.
