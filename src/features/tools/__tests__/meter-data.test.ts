import { describe, expect, it } from "vitest";
import { parseMeterData } from "../lib/meter-data";
import { SLOTS_PER_DAY } from "../lib/meter-data/usage";

const filled = (value: number, length = SLOTS_PER_DAY) =>
    Array<number>(length).fill(value);

function nem12Stream(
    suffix: string,
    unit: string,
    intervalLength: number,
    days: { date: string; values: number[]; quality?: string }[],
    nmi = "NCDE001111",
) {
    return [
        `200,${nmi},E1B1,1,${suffix},N1,METER1,${unit},${intervalLength},20270101`,
        ...days.map(
            ({ date, values, quality = "A" }) =>
                `300,${date},${values.join(",")},${quality},,,20261209120000,20261209120000`,
        ),
    ];
}

function nem12File(...streams: string[][]) {
    return [
        "100,NEM12,202612091200,MDP1,RETAILER",
        ...streams.flat(),
        "900",
    ].join("\n");
}

describe("meter-data", () => {
    describe(parseMeterData.name, () => {
        it("throws when the file is empty", () => {
            expect(() => parseMeterData("")).toThrow(
                "File has no meter readings",
            );
        });

        it("throws a helpful error for a file that is not NEM12", () => {
            const csv = [
                "Start,End,Total,123:E1 Off peak period",
                "07/12/2026 00:00:00,08/12/2026 00:00:00,8.88,1.4",
            ].join("\n");

            expect(() => parseMeterData(csv)).toThrow("Not a NEM12 file");
        });

        describe("NEM12", () => {
            it("reads usage, controlled load and solar streams", () => {
                const csv = nem12File(
                    nem12Stream("E1", "kWh", 30, [
                        { date: "20261201", values: filled(0.5) },
                    ]),
                    nem12Stream("E2", "KWH", 30, [
                        { date: "20261201", values: filled(0.1) },
                    ]),
                    nem12Stream("B1", "kWh", 30, [
                        {
                            date: "20261201",
                            values: filled(0.25),
                            quality: "E52",
                        },
                    ]),
                );

                const data = parseMeterData(csv);

                expect(data.nmi).toBe("NCDE001111");
                expect(data.days.map((day) => day.date)).toEqual([
                    "2026-12-01",
                ]);
                expect(data.days[0].consumption).toEqual(filled(0.5));
                expect(data.days[0].controlledLoad).toEqual(filled(0.1));
                expect(data.days[0].generation).toEqual(filled(0.25));
                expect(data.estimatedReadings).toBe(SLOTS_PER_DAY);
            });

            it("converts Wh and adds 5 minute intervals into half hours", () => {
                const csv = nem12File(
                    nem12Stream("E1", "Wh", 5, [
                        { date: "20261201", values: filled(100, 288) },
                    ]),
                );

                const [day] = parseMeterData(csv).days;

                expect(day.consumption[0]).toBeCloseTo(0.6);
                expect(day.consumption[47]).toBeCloseTo(0.6);
            });

            it("counts estimated readings from 400 records on variable quality days", () => {
                const csv = nem12File([
                    ...nem12Stream("E1", "kWh", 30, [
                        { date: "20261201", values: filled(1), quality: "V" },
                    ]),
                    "400,1,10,A,,",
                    "400,11,14,S53,,",
                    "400,15,48,A,,",
                ]);

                expect(parseMeterData(csv).estimatedReadings).toBe(4);
            });

            it("skips streams that are not energy", () => {
                const csv = nem12File(
                    nem12Stream("E1", "kWh", 30, [
                        { date: "20261201", values: filled(1) },
                    ]),
                    nem12Stream("Q1", "kvarh", 30, [
                        { date: "20261201", values: filled(9) },
                    ]),
                );

                const data = parseMeterData(csv);

                expect(data.days[0].consumption).toEqual(filled(1));
                expect(data.readings).toBe(SLOTS_PER_DAY);
            });

            it("rejects a file with more than one NMI", () => {
                const csv = nem12File(
                    nem12Stream(
                        "E1",
                        "kWh",
                        30,
                        [{ date: "20261201", values: filled(1) }],
                        "NMI1",
                    ),
                    nem12Stream(
                        "E1",
                        "kWh",
                        30,
                        [{ date: "20261201", values: filled(1) }],
                        "NMI2",
                    ),
                );

                expect(() => parseMeterData(csv)).toThrow(
                    "File contains more than one NMI (NMI1, NMI2)",
                );
            });

            it("rejects unsupported interval lengths", () => {
                const csv = nem12File(
                    nem12Stream("E1", "kWh", 60, [
                        { date: "20261201", values: filled(1, 24) },
                    ]),
                );

                expect(() => parseMeterData(csv)).toThrow(
                    "Unsupported 60 minute intervals",
                );
            });
        });
    });
});
