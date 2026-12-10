import { describe, expect, it } from "vitest";
import { parseMeterData } from "../lib/meter-data";
import { SLOTS_PER_DAY } from "../lib/meter-data/usage";

const filled = (value: number, length = SLOTS_PER_DAY) =>
    Array<number>(length).fill(value);

function slotLabel(slot: number) {
    const hours = String(Math.floor(slot / 2) % 24).padStart(2, "0");
    return `${hours}:${slot % 2 ? "30" : "00"}`;
}

const dailyColumnsHeader = [
    "NMI",
    "METER SERIAL NUMBER",
    "CON/GEN",
    "DATE",
    "ESTIMATED?",
    ...Array.from(
        { length: SLOTS_PER_DAY },
        (_, slot) => `${slotLabel(slot)} - ${slotLabel(slot + 1)}`,
    ),
].join(",");

function dailyColumnsRow(
    type: string,
    date: string,
    values: (number | string)[],
    estimated = "No",
    nmi = "QB0000000001",
) {
    return [nmi, "123", type, date, estimated, ...values].join(",");
}

const intervalRowsHeader =
    "AccountNumber,NMI,DeviceNumber,DeviceType,RegisterCode,RateTypeDescription,StartDate,EndDate,ProfileReadValue,RegisterReadValue,QualityFlag";

function intervalRow(
    register: string,
    description: string,
    start: string,
    end: string,
    value: number,
    quality = "A",
    nmi = "QB0000000002",
) {
    return [
        "1",
        nmi,
        "000",
        "COMMS4D",
        register,
        description,
        start,
        end,
        value,
        0,
        quality,
    ].join(",");
}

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

        it("throws a helpful error for an unrecognised file", () => {
            const csv = [
                "Start,End,Total,123:E1 Off peak period",
                "07/12/2026 00:00:00,08/12/2026 00:00:00,8.88,1.4",
            ].join("\n");

            expect(() => parseMeterData(csv)).toThrow(
                /Unrecognised file.*NEM12.*Daily rows with half hour columns.*Interval rows/,
            );
        });

        describe("daily rows with half hour columns", () => {
            it("groups consumption, generation and controlled load by date", () => {
                const csv = [
                    dailyColumnsHeader,
                    dailyColumnsRow("Consumption", "12/11/2026", filled(1)),
                    dailyColumnsRow("Generation", "12/11/2026", filled(2)),
                    dailyColumnsRow(
                        "Controlled Load Consumption",
                        "12/11/2026",
                        filled(3),
                    ),
                    dailyColumnsRow(
                        "Consumption",
                        "1/11/2026",
                        filled(4),
                        "Yes",
                    ),
                ].join("\r\n");

                const data = parseMeterData(csv);

                expect(data.format).toBe("Daily rows with half hour columns");
                expect(data.nmi).toBe("QB0000000001");
                expect(data.days.map((day) => day.date)).toEqual([
                    "2026-11-01",
                    "2026-11-12",
                ]);
                expect(data.days[0].consumption).toEqual(filled(4));
                expect(data.days[0].generation).toEqual(filled(0));
                expect(data.days[1].generation).toEqual(filled(2));
                expect(data.days[1].controlledLoad).toEqual(filled(3));
                expect(data.readings).toBe(SLOTS_PER_DAY * 4);
                expect(data.estimatedReadings).toBe(SLOTS_PER_DAY);
            });

            it("throws when interval columns are missing", () => {
                const csv = [
                    "CON/GEN,DATE,00:00 - 00:30",
                    "Consumption,1/11/2026,1",
                ].join("\n");

                expect(() => parseMeterData(csv)).toThrow(
                    "Expected 48 half hour interval columns",
                );
            });

            it("throws on an invalid reading", () => {
                const values: (number | string)[] = filled(1);
                values[3] = "abc";
                const csv = [
                    dailyColumnsHeader,
                    dailyColumnsRow("Consumption", "1/11/2026", values),
                ].join("\n");

                expect(() => parseMeterData(csv)).toThrow(
                    'Invalid reading "abc" on 2026-11-01',
                );
            });
        });

        describe("interval rows", () => {
            it("maps registers to channels and parses 12 hour times", () => {
                const csv = [
                    intervalRowsHeader,
                    intervalRow(
                        "1#B1",
                        "Solar",
                        "24/08/2026 12:00:00 AM",
                        "24/08/2026 12:29:59 AM",
                        0.5,
                    ),
                    intervalRow(
                        "1#E1",
                        "DMOTimeOfUse",
                        "24/08/2026 12:30:00 AM",
                        "24/08/2026 12:59:59 AM",
                        1.2,
                    ),
                    intervalRow(
                        "1#E2",
                        "Controlledload",
                        "24/08/2026 12:30:00 PM",
                        "24/08/2026 12:59:59 PM",
                        0.3,
                        "E",
                    ),
                    intervalRow(
                        "1#E1",
                        "DMOTimeOfUse",
                        "24/08/2026 11:30:00 PM",
                        "24/08/2026 11:59:59 PM",
                        0.7,
                    ),
                ].join("\n");

                const data = parseMeterData(csv);

                expect(data.format).toBe("Interval rows");
                expect(data.nmi).toBe("QB0000000002");
                expect(data.days).toHaveLength(1);
                expect(data.days[0].generation[0]).toBe(0.5);
                expect(data.days[0].consumption[1]).toBe(1.2);
                expect(data.days[0].controlledLoad[25]).toBe(0.3);
                expect(data.days[0].consumption[47]).toBe(0.7);
                expect(data.readings).toBe(4);
                expect(data.estimatedReadings).toBe(1);
            });

            it("adds shorter intervals into half hours", () => {
                const csv = [
                    intervalRowsHeader,
                    intervalRow(
                        "1#E1",
                        "Usage",
                        "2026-08-24 13:00:00",
                        "2026-08-24 13:15:00",
                        0.25,
                    ),
                    intervalRow(
                        "1#E1",
                        "Usage",
                        "2026-08-24 13:15:00",
                        "2026-08-24 13:30:00",
                        0.5,
                    ),
                ].join("\n");

                expect(parseMeterData(csv).days[0].consumption[26]).toBe(0.75);
            });

            it("rejects intervals longer than half an hour", () => {
                const csv = [
                    intervalRowsHeader,
                    intervalRow(
                        "1#E1",
                        "Usage",
                        "24/08/2026 01:00:00 AM",
                        "24/08/2026 01:59:59 AM",
                        1,
                    ),
                ].join("\n");

                expect(() => parseMeterData(csv)).toThrow(
                    "Unsupported 60 minute intervals",
                );
            });

            it("rejects an unknown register", () => {
                const csv = [
                    intervalRowsHeader,
                    intervalRow(
                        "1#Q1",
                        "Reactive",
                        "24/08/2026 01:00:00 AM",
                        "24/08/2026 01:29:59 AM",
                        1,
                    ),
                ].join("\n");

                expect(() => parseMeterData(csv)).toThrow(
                    'Unknown register "1#Q1"',
                );
            });

            it("rejects a file with more than one NMI", () => {
                const csv = [
                    intervalRowsHeader,
                    intervalRow(
                        "1#E1",
                        "Usage",
                        "24/08/2026 01:00:00 AM",
                        "24/08/2026 01:29:59 AM",
                        1,
                        "A",
                        "QB1",
                    ),
                    intervalRow(
                        "1#E1",
                        "Usage",
                        "24/08/2026 01:00:00 AM",
                        "24/08/2026 01:29:59 AM",
                        1,
                        "A",
                        "QB2",
                    ),
                ].join("\n");

                expect(() => parseMeterData(csv)).toThrow(
                    "File contains more than one NMI (QB1, QB2)",
                );
            });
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

                expect(data.format).toBe("NEM12");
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
