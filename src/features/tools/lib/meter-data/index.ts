import { isNem12, parseNem12 } from "./nem12";
import { MeterData, splitCsv } from "./usage";

export function parseMeterData(csv: string): MeterData {
    const rows = splitCsv(csv);
    if (rows.length < 2) {
        throw new Error("File has no meter readings");
    }

    if (!isNem12(rows)) {
        throw new Error(
            "Not a NEM12 file. Request your interval data in NEM12 format from your distributor.",
        );
    }

    return parseNem12(rows);
}
