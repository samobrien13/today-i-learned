export const SLOTS_PER_DAY = 48;

export type DailyUsage = {
    date: string;
    consumption: number[];
    generation: number[];
    controlledLoad: number[];
};

export type TariffPeriod = {
    id: string;
    name: string;
    start: number;
    end: number;
    rate: number;
};

export type Plan = {
    id: string;
    name: string;
    supplyCharge: number;
    controlledLoadRate: number;
    importPeriods: TariffPeriod[];
    feedInPeriods: TariffPeriod[];
};

export type DailyCost = {
    date: string;
    periods: Record<string, number>;
    controlledLoad: number;
    supply: number;
    feedIn: number;
    total: number;
};

export type CoverageError = {
    type: "gap" | "overlap";
    start: number;
    end: number;
};

const READING_TYPES: Record<string, keyof Omit<DailyUsage, "date">> = {
    consumption: "consumption",
    generation: "generation",
    "controlled load consumption": "controlledLoad",
};

const INTERVAL_HEADER = /^\d{2}:\d{2} - \d{2}:\d{2}$/;

function splitCsvLine(line: string) {
    return line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
}

function toIsoDate(value: string) {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (!match) {
        throw new Error(`Invalid date "${value}", expected D/MM/YYYY`);
    }
    const [, day, month, year] = match;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function emptyDay(date: string): DailyUsage {
    return {
        date,
        consumption: Array(SLOTS_PER_DAY).fill(0),
        generation: Array(SLOTS_PER_DAY).fill(0),
        controlledLoad: Array(SLOTS_PER_DAY).fill(0),
    };
}

export function parseMeterUsageCsv(csv: string): DailyUsage[] {
    const lines = csv
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

    if (lines.length < 2) {
        throw new Error("File has no meter readings");
    }

    const header = splitCsvLine(lines[0]).map((cell) => cell.toUpperCase());
    const typeIndex = header.indexOf("CON/GEN");
    const dateIndex = header.indexOf("DATE");
    const firstInterval = header.findIndex((cell) =>
        INTERVAL_HEADER.test(cell),
    );
    const intervalCount = header.filter((cell) =>
        INTERVAL_HEADER.test(cell),
    ).length;

    if (typeIndex === -1 || dateIndex === -1) {
        throw new Error("Missing CON/GEN or DATE column");
    }
    if (firstInterval === -1 || intervalCount !== SLOTS_PER_DAY) {
        throw new Error("Expected 48 half hour interval columns");
    }

    const days = new Map<string, DailyUsage>();

    for (const line of lines.slice(1)) {
        const cells = splitCsvLine(line);
        const type = READING_TYPES[cells[typeIndex]?.toLowerCase()];
        if (!type) {
            continue;
        }
        const date = toIsoDate(cells[dateIndex]);
        const day = days.get(date) ?? emptyDay(date);
        day[type] = cells
            .slice(firstInterval, firstInterval + SLOTS_PER_DAY)
            .map((value) => {
                const kwh = Number(value);
                if (value === "" || Number.isNaN(kwh)) {
                    throw new Error(`Invalid reading "${value}" on ${date}`);
                }
                return kwh;
            });
        days.set(date, day);
    }

    if (days.size === 0) {
        throw new Error("File has no meter readings");
    }

    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function periodSlots({ start, end }: Pick<TariffPeriod, "start" | "end">) {
    const length =
        (((end - start) % SLOTS_PER_DAY) + SLOTS_PER_DAY) % SLOTS_PER_DAY ||
        SLOTS_PER_DAY;
    return Array.from(
        { length },
        (_, offset) => (start + offset) % SLOTS_PER_DAY,
    );
}

export function findCoverageErrors(periods: TariffPeriod[]): CoverageError[] {
    const counts = Array<number>(SLOTS_PER_DAY).fill(0);
    for (const period of periods) {
        for (const slot of periodSlots(period)) {
            counts[slot]++;
        }
    }

    const errors: CoverageError[] = [];
    for (let slot = 0; slot < SLOTS_PER_DAY; slot++) {
        const type =
            counts[slot] === 0 ? "gap" : counts[slot] > 1 ? "overlap" : null;
        if (!type) {
            continue;
        }
        const previous = errors.at(-1);
        if (previous?.type === type && previous.end === slot) {
            previous.end = slot + 1;
        } else {
            errors.push({ type, start: slot, end: slot + 1 });
        }
    }
    return errors;
}

function rateBySlot(periods: TariffPeriod[]) {
    const slots = Array<TariffPeriod | undefined>(SLOTS_PER_DAY);
    for (const period of periods) {
        for (const slot of periodSlots(period)) {
            slots[slot] = period;
        }
    }
    return slots;
}

export function calculateDailyCosts(
    usage: DailyUsage[],
    plan: Plan,
): DailyCost[] {
    const importBySlot = rateBySlot(plan.importPeriods);
    const feedInBySlot = rateBySlot(plan.feedInPeriods);

    return usage.map((day) => {
        const periods = Object.fromEntries(
            plan.importPeriods.map((period) => [period.id, 0]),
        );
        let feedIn = 0;
        let controlledLoad = 0;

        for (let slot = 0; slot < SLOTS_PER_DAY; slot++) {
            const importPeriod = importBySlot[slot];
            if (importPeriod) {
                periods[importPeriod.id] +=
                    day.consumption[slot] * importPeriod.rate;
            }
            feedIn -= day.generation[slot] * (feedInBySlot[slot]?.rate ?? 0);
            controlledLoad +=
                day.controlledLoad[slot] * plan.controlledLoadRate;
        }

        const supply = plan.supplyCharge * 100;
        const total =
            Object.values(periods).reduce((sum, cents) => sum + cents, 0) +
            controlledLoad +
            supply +
            feedIn;

        return {
            date: day.date,
            periods,
            controlledLoad,
            supply,
            feedIn,
            total,
        };
    });
}

export function formatSlot(slot: number) {
    const hours = Math.floor(slot / 2) % 24;
    const minutes = slot % 2 === 0 ? "00" : "30";
    return `${hours.toString().padStart(2, "0")}:${minutes}`;
}

export function formatCents(cents: number) {
    return (cents / 100).toLocaleString("en-AU", {
        style: "currency",
        currency: "AUD",
    });
}
