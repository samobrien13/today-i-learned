"use client";

import { ChangeEvent, useState } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import useLocalStorage from "@/hooks/use-local-storage";
import {
    DailyUsage,
    parseMeterUsageCsv,
    Plan,
} from "@/features/tools/lib/energy-cost";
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
    const [usage, setUsage] = useState<DailyUsage[]>([]);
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
            setUsage(parseMeterUsageCsv(await file.text()));
            setError(null);
        } catch (e) {
            setUsage([]);
            setError(e instanceof Error ? e.message : "Unable to read file");
        }
    };

    const updatePlan = (plan: Plan) =>
        setPlans(plans.map((p) => (p.id === plan.id ? plan : p)));

    return (
        <>
            <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor="meter-data">Meter usage data</FieldLabel>
                <Input
                    id="meter-data"
                    type="file"
                    className="file:mr-4 file:h-full file:cursor-pointer"
                    accept=".csv,text/csv"
                    onChange={onFileChange}
                />
                <FieldDescription>
                    {error ??
                        "CSV of half hour interval data downloaded from your energy distributor. The file stays in your browser."}
                </FieldDescription>
            </Field>
            {usage.length > 0 ? (
                <div className="text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-sm">
                    <span>
                        {usage[0].date} to {usage.at(-1)?.date} ({usage.length}{" "}
                        days)
                    </span>
                    <span>Imported {sumKwh(usage, "consumption")} kWh</span>
                    <span>Exported {sumKwh(usage, "generation")} kWh</span>
                    <span>
                        Controlled load {sumKwh(usage, "controlledLoad")} kWh
                    </span>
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
