import {
    assertIntervalLength,
    Channel,
    createUsageCollector,
    MeterDataParser,
    parseKwh,
} from "./usage";

const NAME = "NEM12";

const KWH_MULTIPLIERS: Record<string, number> = {
    WH: 0.001,
    KWH: 1,
    MWH: 1000,
};

type DataStream = {
    channel: Channel | null;
    multiplier: number;
    intervalLength: number;
};

function channelFor(suffix: string): Channel | null {
    const code = suffix.toUpperCase();
    if (code.startsWith("B")) {
        return "generation";
    }
    if (code === "E1") {
        return "consumption";
    }
    // E2 and above are conventionally controlled load elements on NEM12 data streams.
    if (code.startsWith("E")) {
        return "controlledLoad";
    }
    return null;
}

function parseNem12Date(value: string) {
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
    if (!match) {
        throw new Error(`Invalid NEM12 interval date "${value}"`);
    }
    return `${match[1]}-${match[2]}-${match[3]}`;
}

function isEstimated(qualityMethod: string | undefined) {
    return !(qualityMethod ?? "A").toUpperCase().startsWith("A");
}

export const nem12: MeterDataParser = {
    name: NAME,
    detect: (rows) =>
        (rows[0][0] === "100" && rows[0][1]?.toUpperCase() === "NEM12") ||
        rows[0][0] === "200",
    parse: (rows) => {
        const usage = createUsageCollector(NAME);
        let stream: DataStream | null = null;
        let variableQuality = false;

        for (const cells of rows) {
            switch (cells[0]) {
                case "200": {
                    const [, nmi, , , suffix, , , unit, length] = cells;
                    const intervalLength = Number(length);
                    assertIntervalLength(intervalLength);
                    const multiplier = KWH_MULTIPLIERS[unit?.toUpperCase()];
                    usage.addNmi(nmi);
                    stream = {
                        channel: multiplier ? channelFor(suffix ?? "") : null,
                        multiplier: multiplier ?? 0,
                        intervalLength,
                    };
                    break;
                }
                case "300": {
                    if (!stream) {
                        throw new Error(
                            "NEM12 interval data before a 200 record",
                        );
                    }
                    const date = parseNem12Date(cells[1]);
                    const count = 1440 / stream.intervalLength;
                    const qualityMethod = cells[2 + count];
                    variableQuality = qualityMethod?.toUpperCase() === "V";
                    if (!stream.channel) {
                        variableQuality = false;
                        break;
                    }
                    for (let i = 0; i < count; i++) {
                        usage.add(
                            date,
                            i * stream.intervalLength,
                            stream.channel,
                            parseKwh(cells[2 + i], `on ${date}`) *
                                stream.multiplier,
                            !variableQuality && isEstimated(qualityMethod),
                        );
                    }
                    break;
                }
                case "400": {
                    if (variableQuality && isEstimated(cells[3])) {
                        usage.countEstimated(
                            Number(cells[2]) - Number(cells[1]) + 1,
                        );
                    }
                    break;
                }
            }
        }

        return usage.result();
    },
};
