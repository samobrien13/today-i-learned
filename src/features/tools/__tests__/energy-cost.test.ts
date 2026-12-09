import { describe, expect, it } from "vitest";
import {
    calculateDailyCosts,
    DailyUsage,
    findCoverageErrors,
    parseMeterUsageCsv,
    Plan,
    SLOTS_PER_DAY,
    TariffPeriod,
} from "../lib/energy-cost";

const intervalHeaders = Array.from({ length: SLOTS_PER_DAY }, (_, slot) => {
    const format = (s: number) =>
        `${String(Math.floor(s / 2) % 24).padStart(2, "0")}:${s % 2 ? "30" : "00"}`;
    return `${format(slot)} - ${format(slot + 1)}`;
});

const header = [
    "NMI",
    "METER SERIAL NUMBER",
    "CON/GEN",
    "DATE",
    "ESTIMATED?",
    ...intervalHeaders,
].join(",");

function row(type: string, date: string, values: number[]) {
    return ["QB1", "250", type, date, "No", ...values].join(",");
}

const filled = (value: number) => Array(SLOTS_PER_DAY).fill(value);

function period(
    start: number,
    end: number,
    rate: number,
    id = `${start}-${end}`,
): TariffPeriod {
    return { id, name: id, start, end, rate };
}

describe("energy-cost", () => {
    describe(parseMeterUsageCsv.name, () => {
        it("groups consumption, generation and controlled load by date", () => {
            const csv = [
                header,
                row("Consumption", "12/11/2026", filled(1)),
                row("Generation", "12/11/2026", filled(2)),
                row("Controlled Load Consumption", "12/11/2026", filled(3)),
                row("Consumption", "1/11/2026", filled(4)),
            ].join("\r\n");

            const usage = parseMeterUsageCsv(csv);

            expect(usage.map((day) => day.date)).toEqual([
                "2026-11-01",
                "2026-11-12",
            ]);
            expect(usage[0].consumption).toEqual(filled(4));
            expect(usage[0].generation).toEqual(filled(0));
            expect(usage[1].generation).toEqual(filled(2));
            expect(usage[1].controlledLoad).toEqual(filled(3));
        });

        it("throws when interval columns are missing", () => {
            expect(() =>
                parseMeterUsageCsv("CON/GEN,DATE\nConsumption,1/11/2026"),
            ).toThrow("Expected 48 half hour interval columns");
        });

        it("throws on an invalid reading", () => {
            const values: (number | string)[] = filled(1);
            values[3] = "abc";
            const csv = [
                header,
                ["QB1", "250", "Consumption", "1/11/2026", "No", ...values],
            ].join("\n");

            expect(() => parseMeterUsageCsv(csv)).toThrow(
                'Invalid reading "abc" on 2026-11-01',
            );
        });

        it("throws when there are no readings", () => {
            expect(() => parseMeterUsageCsv(header)).toThrow(
                "File has no meter readings",
            );
        });
    });

    describe(findCoverageErrors.name, () => {
        it("accepts periods covering the whole day including wrap around", () => {
            expect(
                findCoverageErrors([
                    period(22, 32, 6),
                    period(32, 42, 50),
                    period(42, 22, 30),
                ]),
            ).toEqual([]);
        });

        it("treats equal start and end as the whole day", () => {
            expect(findCoverageErrors([period(0, 0, 5)])).toEqual([]);
        });

        it("reports gaps and overlaps as ranges", () => {
            expect(
                findCoverageErrors([period(0, 20, 10), period(16, 40, 10)]),
            ).toEqual([
                { type: "overlap", start: 16, end: 20 },
                { type: "gap", start: 40, end: 48 },
            ]);
        });
    });

    describe(calculateDailyCosts.name, () => {
        it("prices each half hour by its period and credits feed in", () => {
            const consumption = filled(0);
            consumption[10] = 2;
            consumption[35] = 1;
            const generation = filled(0);
            generation[24] = 3;
            const usage: DailyUsage[] = [
                {
                    date: "2026-11-01",
                    consumption,
                    generation,
                    controlledLoad: filled(0.1),
                },
            ];
            const plan: Plan = {
                id: "plan",
                name: "Plan",
                supplyCharge: 1.1,
                controlledLoadRate: 20,
                importPeriods: [
                    period(22, 32, 6, "off-peak"),
                    period(32, 42, 50, "peak"),
                    period(42, 22, 30, "shoulder"),
                ],
                feedInPeriods: [period(0, 0, 5, "feed-in")],
            };

            const [day] = calculateDailyCosts(usage, plan);

            expect(day.periods).toEqual({
                "off-peak": 0,
                peak: 50,
                shoulder: 60,
            });
            expect(day.feedIn).toBe(-15);
            expect(day.controlledLoad).toBeCloseTo(96);
            expect(day.supply).toBeCloseTo(110);
            expect(day.total).toBeCloseTo(301);
        });
    });
});
