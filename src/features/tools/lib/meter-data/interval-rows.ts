import {
    assertIntervalLength,
    Channel,
    createUsageCollector,
    MeterDataParser,
    normaliseHeader,
    parseDateTime,
    parseKwh,
} from "./usage";

const NAME = "Interval rows";

function columns(rows: string[][]) {
    const header = normaliseHeader(rows[0]);
    return {
        nmi: header.indexOf("nmi"),
        register: header.indexOf("registercode"),
        description: header.indexOf("ratetypedescription"),
        start: header.indexOf("startdate"),
        end: header.indexOf("enddate"),
        value: header.indexOf("profilereadvalue"),
        quality: header.indexOf("qualityflag"),
    };
}

function channelFor(description: string, register: string): Channel {
    const type = description.toLowerCase();
    if (/solar|generation|export|feed/.test(type)) {
        return "generation";
    }
    if (type.includes("controlled")) {
        return "controlledLoad";
    }
    const suffix = (register.split("#").at(-1) ?? "").toUpperCase();
    if (suffix.startsWith("B")) {
        return "generation";
    }
    if (suffix.startsWith("E")) {
        return "consumption";
    }
    throw new Error(
        `Unknown register "${register || description}", expected usage, controlled load or solar`,
    );
}

export const intervalRows: MeterDataParser = {
    name: NAME,
    detect: (rows) => {
        const { register, description, start, value } = columns(rows);
        return (
            start !== -1 &&
            value !== -1 &&
            (register !== -1 || description !== -1)
        );
    },
    parse: (rows) => {
        const cols = columns(rows);
        const usage = createUsageCollector(NAME);

        for (const cells of rows.slice(1)) {
            const start = parseDateTime(cells[cols.start]);
            if (cols.end !== -1 && cells[cols.end]) {
                const end = parseDateTime(cells[cols.end]);
                assertIntervalLength(
                    Math.round(end.timestamp - start.timestamp),
                );
            }
            const quality = cells[cols.quality]?.toUpperCase();
            usage.addNmi(cells[cols.nmi]);
            usage.add(
                start.date,
                start.minuteOfDay,
                channelFor(
                    cells[cols.description] ?? "",
                    cells[cols.register] ?? "",
                ),
                parseKwh(cells[cols.value], `at ${cells[cols.start]}`),
                Boolean(quality) && quality !== "A",
            );
        }

        return usage.result();
    },
};
