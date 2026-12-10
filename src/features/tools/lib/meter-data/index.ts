import { dailyColumns } from "./daily-columns";
import { intervalRows } from "./interval-rows";
import { nem12 } from "./nem12";
import { MeterData, splitCsv } from "./usage";

export const METER_DATA_PARSERS = [nem12, dailyColumns, intervalRows];

export function parseMeterData(csv: string): MeterData {
    const rows = splitCsv(csv);
    if (rows.length < 2) {
        throw new Error("File has no meter readings");
    }

    const parser = METER_DATA_PARSERS.find((p) => p.detect(rows));
    if (!parser) {
        throw new Error(
            `Unrecognised file. It needs half hour readings in one of these formats: ${METER_DATA_PARSERS.map((p) => p.name).join(", ")}. Your distributor can send you a NEM12 file on request.`,
        );
    }

    return parser.parse(rows);
}
