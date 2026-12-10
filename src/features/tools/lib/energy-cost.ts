import { DailyUsage, SLOTS_PER_DAY } from "./meter-data/usage";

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
