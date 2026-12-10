import {
    Channel,
    createUsageCollector,
    MeterDataParser,
    normaliseHeader,
    parseDate,
    parseKwh,
    SLOTS_PER_DAY,
} from "./usage";

const NAME = "Daily rows with half hour columns";
const INTERVAL_HEADER = /^\d{2}:\d{2} - \d{2}:\d{2}$/;

const CHANNELS: Record<string, Channel> = {
    consumption: "consumption",
    generation: "generation",
    "controlled load consumption": "controlledLoad",
};

function columns(rows: string[][]) {
    const header = normaliseHeader(rows[0]);
    return {
        nmi: header.indexOf("nmi"),
        type: header.indexOf("con/gen"),
        date: header.indexOf("date"),
        estimated: header.indexOf("estimated?"),
        firstInterval: rows[0].findIndex((cell) => INTERVAL_HEADER.test(cell)),
        intervals: rows[0].filter((cell) => INTERVAL_HEADER.test(cell)).length,
    };
}

export const dailyColumns: MeterDataParser = {
    name: NAME,
    detect: (rows) => {
        const { type, date, firstInterval } = columns(rows);
        return type !== -1 && date !== -1 && firstInterval !== -1;
    },
    parse: (rows) => {
        const cols = columns(rows);
        if (cols.intervals !== SLOTS_PER_DAY) {
            throw new Error("Expected 48 half hour interval columns");
        }
        const usage = createUsageCollector(NAME);

        for (const cells of rows.slice(1)) {
            const channel = CHANNELS[cells[cols.type]?.toLowerCase()];
            if (!channel) {
                continue;
            }
            const date = parseDate(cells[cols.date]);
            const estimated = cells[cols.estimated]?.toLowerCase() === "yes";
            usage.addNmi(cells[cols.nmi]);
            for (let slot = 0; slot < SLOTS_PER_DAY; slot++) {
                usage.add(
                    date,
                    slot * 30,
                    channel,
                    parseKwh(cells[cols.firstInterval + slot], `on ${date}`),
                    estimated,
                );
            }
        }

        return usage.result();
    },
};
