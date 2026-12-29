"use client";

import { ChangeEvent, useState } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Link } from "@/components/ui/link";
import useLocalStorage from "@/hooks/use-local-storage";
import { Plan } from "@/features/tools/lib/energy-cost";
import { parseMeterData } from "@/features/tools/lib/meter-data";
import { DailyUsage, MeterData } from "@/features/tools/lib/meter-data/usage";
import { createPlan, PlanEditor } from "./plan-editor";
import { Results } from "./results";

const STORAGE_KEY = "energy-cost-calculator:plans";

function sumKwh(usage: DailyUsage[], key: keyof Omit<DailyUsage, "date">) {
    return usage
        .flatMap((day) => day[key])
        .reduce((sum, kwh) => sum + kwh, 0)
        .toFixed(1);
}

function Calculator() {
    const [meterData, setMeterData] = useState<MeterData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [plans, setPlans] = useLocalStorage<Plan[]>(STORAGE_KEY, [
        createPlan("Plan A"),
    ]);

    const onFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) {
            return;
        }
        try {
            setMeterData(parseMeterData(await file.text()));
            setError(null);
        } catch (e) {
            setMeterData(null);
            setError(e instanceof Error ? e.message : "Unable to read file");
        }
    };

    const usage = meterData?.days ?? [];

    const updatePlan = (plan: Plan) =>
        setPlans(plans.map((p) => (p.id === plan.id ? plan : p)));

    return (
        <>
            <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor="meter-data">NEM12 meter data</FieldLabel>
                <Input
                    id="meter-data"
                    type="file"
                    className="file:mr-4 file:h-full file:cursor-pointer"
                    accept=".csv,.dat,.txt,text/csv"
                    onChange={onFileChange}
                />
                <FieldDescription>
                    {error ??
                        "Interval data from your energy distributor in NEM12 format. The file stays in your browser."}
                </FieldDescription>
            </Field>
            <div className="text-muted-foreground flex flex-col gap-2 text-sm">
                <p>
                    NEM12 is the standard file format the Australian Energy
                    Market Operator (AEMO) sets for smart meter interval data.
                    Every distributor in the National Electricity Market can
                    supply it, so it works no matter who your retailer is.
                </p>
                <p>
                    It is a CSV file where the first number on each line says
                    what the line holds. A <code>100</code> line is the header.
                    A <code>200</code> line starts a data stream for your meter
                    (NMI), with its channel (<code>E1</code> for general usage,{" "}
                    <code>E2</code> for controlled load, <code>B1</code> for
                    solar export), unit and interval length. Each{" "}
                    <code>300</code> line holds one day of 5, 15 or 30 minute
                    readings, <code>400</code> lines flag estimated readings and{" "}
                    <code>900</code> ends the file.
                </p>
                <p>
                    In south east Queensland you can request your NEM12 file
                    with the{" "}
                    <Link
                        href="https://www.energex.com.au/contact-us/forms/metering-data-request-form"
                        external
                    >
                        Energex metering data request form
                    </Link>
                    . Elsewhere, ask your local distributor for your meter data
                    in NEM12 format.
                </p>
            </div>
            {meterData ? (
                <div className="text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-sm">
                    {meterData.nmi ? <span>NMI {meterData.nmi}</span> : null}
                    <span>
                        {usage[0].date} to {usage.at(-1)?.date} ({usage.length}{" "}
                        days)
                    </span>
                    <span>Imported {sumKwh(usage, "consumption")} kWh</span>
                    <span>Exported {sumKwh(usage, "generation")} kWh</span>
                    <span>
                        Controlled load {sumKwh(usage, "controlledLoad")} kWh
                    </span>
                    {meterData.estimatedReadings > 0 ? (
                        <span>
                            {meterData.estimatedReadings} of{" "}
                            {meterData.readings} readings estimated
                        </span>
                    ) : null}
                </div>
            ) : null}
            <div className="grid gap-4 lg:grid-cols-2">
                {plans.map((plan) => (
                    <PlanEditor
                        key={plan.id}
                        plan={plan}
                        onChange={updatePlan}
                        onDuplicate={() =>
                            setPlans([
                                ...plans,
                                {
                                    ...structuredClone(plan),
                                    id: crypto.randomUUID(),
                                    name: `${plan.name} copy`,
                                },
                            ])
                        }
                        onRemove={
                            plans.length > 1
                                ? () =>
                                      setPlans(
                                          plans.filter((p) => p.id !== plan.id),
                                      )
                                : undefined
                        }
                    />
                ))}
            </div>
            <Button
                variant="outline"
                className="self-start"
                onClick={() =>
                    setPlans([
                        ...plans,
                        createPlan(
                            `Plan ${String.fromCharCode(65 + plans.length)}`,
                        ),
                    ])
                }
            >
                <PlusIcon /> Add plan to compare
            </Button>
            {usage.length > 0 ? <Results usage={usage} plans={plans} /> : null}
        </>
    );
}

export { Calculator };
