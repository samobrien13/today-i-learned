import { describe, expect, it } from "vitest";
import {
    calculateDailyCosts,
    findCoverageErrors,
    Plan,
    TariffPeriod,
} from "../lib/energy-cost";
import { DailyUsage, SLOTS_PER_DAY } from "../lib/meter-data/usage";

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
