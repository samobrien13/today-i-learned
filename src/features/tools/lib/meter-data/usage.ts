export const SLOTS_PER_DAY = 48;
const MINUTES_PER_SLOT = 30;
const MINUTES_PER_DAY = 1440;

export type Channel = "consumption" | "generation" | "controlledLoad";

export type DailyUsage = {
    date: string;
    consumption: number[];
    generation: number[];
    controlledLoad: number[];
};

export type MeterData = {
    format: string;
    nmi: string | null;
    days: DailyUsage[];
    readings: number;
    estimatedReadings: number;
};

export type MeterDataParser = {
    name: string;
    detect: (rows: string[][]) => boolean;
    parse: (rows: string[][]) => MeterData;
};

export function splitCsv(csv: string): string[][] {
    return csv
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) =>
            line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, "")),
        );
}

export function normaliseHeader(header: string[]) {
    return header.map((cell) => cell.toLowerCase().replace(/[^a-z0-9/?]/g, ""));
}

function isoDate(year: string, month: string, day: string) {
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function parseDate(value: string) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (!match) {
        throw new Error(`Invalid date "${value}", expected D/MM/YYYY`);
    }
    const [, day, month, year] = match;
    return isoDate(year, month, day);
}

export function parseDateTime(value: string) {
    const match =
        /^(?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d{2})-(\d{2}))[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(
            value,
        );
    if (!match) {
        throw new Error(`Invalid date and time "${value}"`);
    }
    const [, d, m, y, isoY, isoM, isoD, h, minute, second, meridiem] = match;
    let hour = Number(h);
    if (meridiem) {
        hour = (hour % 12) + (meridiem.toUpperCase() === "PM" ? 12 : 0);
    }
    const date = y ? isoDate(y, m, d) : isoDate(isoY, isoM, isoD);
    const minuteOfDay = hour * 60 + Number(minute);
    const [year, month, day] = date.split("-").map(Number);
    const timestamp =
        Date.UTC(
            year,
            month - 1,
            day,
            hour,
            Number(minute),
            Number(second ?? 0),
        ) / 60000;
    return { date, minuteOfDay, timestamp };
}

export function parseKwh(value: string | undefined, context: string) {
    const kwh = Number(value);
    if (value === undefined || value === "" || !Number.isFinite(kwh)) {
        throw new Error(`Invalid reading "${value ?? ""}" ${context}`);
    }
    return kwh;
}

export function assertIntervalLength(minutes: number) {
    if (
        minutes <= 0 ||
        minutes > MINUTES_PER_SLOT ||
        MINUTES_PER_SLOT % minutes !== 0
    ) {
        throw new Error(
            `Unsupported ${minutes} minute intervals, expected 5, 15 or 30 minute data`,
        );
    }
}

function emptyDay(date: string): DailyUsage {
    return {
        date,
        consumption: Array(SLOTS_PER_DAY).fill(0),
        generation: Array(SLOTS_PER_DAY).fill(0),
        controlledLoad: Array(SLOTS_PER_DAY).fill(0),
    };
}

export function createUsageCollector(format: string) {
    const days = new Map<string, DailyUsage>();
    const nmis = new Set<string>();
    let readings = 0;
    let estimatedReadings = 0;

    return {
        addNmi(nmi: string | undefined) {
            if (nmi) {
                nmis.add(nmi);
            }
        },
        add(
            date: string,
            minuteOfDay: number,
            channel: Channel,
            kwh: number,
            estimated = false,
        ) {
            if (minuteOfDay < 0 || minuteOfDay >= MINUTES_PER_DAY) {
                throw new Error(`Invalid time of day on ${date}`);
            }
            const day = days.get(date) ?? emptyDay(date);
            day[channel][Math.floor(minuteOfDay / MINUTES_PER_SLOT)] += kwh;
            days.set(date, day);
            readings++;
            if (estimated) {
                estimatedReadings++;
            }
        },
        countEstimated(count: number) {
            estimatedReadings += count;
        },
        result(): MeterData {
            if (nmis.size > 1) {
                throw new Error(
                    `File contains more than one NMI (${[...nmis].join(", ")}). Upload data for one meter at a time.`,
                );
            }
            if (days.size === 0) {
                throw new Error("File has no interval readings");
            }
            return {
                format,
                nmi: [...nmis][0] ?? null,
                days: [...days.values()].sort((a, b) =>
                    a.date.localeCompare(b.date),
                ),
                readings,
                estimatedReadings,
            };
        },
    };
}
