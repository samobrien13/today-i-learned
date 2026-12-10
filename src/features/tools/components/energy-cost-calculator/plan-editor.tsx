"use client";

import { CopyIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    findCoverageErrors,
    formatSlot,
    Plan,
    TariffPeriod,
} from "@/features/tools/lib/energy-cost";
import { SLOTS_PER_DAY } from "@/features/tools/lib/meter-data/usage";

const SLOT_ITEMS = Array.from({ length: SLOTS_PER_DAY }, (_, slot) => ({
    value: slot,
    label: formatSlot(slot),
}));

function period(
    name: string,
    start: number,
    end: number,
    rate: number,
): TariffPeriod {
    return { id: crypto.randomUUID(), name, start, end, rate };
}

function createPlan(name: string): Plan {
    return {
        id: crypto.randomUUID(),
        name,
        supplyCharge: 1.1,
        controlledLoadRate: 25,
        importPeriods: [
            period("Off peak", 22, 32, 6),
            period("Peak", 32, 42, 50),
            period("Shoulder", 42, 22, 30),
        ],
        feedInPeriods: [period("Feed-in", 0, 0, 5)],
    };
}

function toNumber(value: number) {
    return Number.isNaN(value) ? 0 : value;
}

type SlotSelectProps = {
    label: string;
    value: number;
    onChange: (slot: number) => void;
};

function SlotSelect({ label, value, onChange }: SlotSelectProps) {
    return (
        <Select
            items={SLOT_ITEMS}
            value={value}
            onValueChange={(slot) => onChange(slot ?? 0)}
        >
            <SelectTrigger aria-label={label} className="w-24">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                {SLOT_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                        {item.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

type PeriodsEditorProps = {
    label: string;
    periods: TariffPeriod[];
    onChange: (periods: TariffPeriod[]) => void;
};

function PeriodsEditor({ label, periods, onChange }: PeriodsEditorProps) {
    const errors = findCoverageErrors(periods);
    const update = (id: string, changes: Partial<TariffPeriod>) =>
        onChange(periods.map((p) => (p.id === id ? { ...p, ...changes } : p)));

    return (
        <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{label}</legend>
            {periods.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-2">
                    <Input
                        aria-label="Name"
                        className="min-w-24 flex-1"
                        value={p.name}
                        onChange={(e) => update(p.id, { name: e.target.value })}
                    />
                    <SlotSelect
                        label="Start"
                        value={p.start}
                        onChange={(start) => update(p.id, { start })}
                    />
                    <span className="text-muted-foreground text-sm">to</span>
                    <SlotSelect
                        label="End"
                        value={p.end}
                        onChange={(end) => update(p.id, { end })}
                    />
                    <div className="flex w-32 items-center gap-1">
                        <Input
                            aria-label="Rate in cents per kWh"
                            type="number"
                            min={0}
                            step={0.01}
                            value={p.rate}
                            onChange={(e) =>
                                update(p.id, {
                                    rate: toNumber(e.target.valueAsNumber),
                                })
                            }
                        />
                        <span className="text-muted-foreground text-sm">
                            c/kWh
                        </span>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove period"
                        disabled={periods.length === 1}
                        onClick={() =>
                            onChange(periods.filter((x) => x.id !== p.id))
                        }
                    >
                        <Trash2Icon />
                    </Button>
                </div>
            ))}
            {errors.length > 0 ? (
                <ul className="text-destructive text-sm">
                    {errors.map((error) => (
                        <li key={`${error.type}-${error.start}`}>
                            {error.type === "gap" ? "Not covered" : "Overlaps"}:{" "}
                            {error.end - error.start === SLOTS_PER_DAY
                                ? "all day"
                                : `${formatSlot(error.start)} to ${formatSlot(error.end)}`}
                        </li>
                    ))}
                </ul>
            ) : null}
            <Button
                variant="ghost"
                size="sm"
                className="self-start"
                onClick={() =>
                    onChange([...periods, period("New period", 0, 0, 0)])
                }
            >
                <PlusIcon /> Add period
            </Button>
        </fieldset>
    );
}

type PlanEditorProps = {
    plan: Plan;
    onChange: (plan: Plan) => void;
    onDuplicate: () => void;
    onRemove?: () => void;
};

function PlanEditor({
    plan,
    onChange,
    onDuplicate,
    onRemove,
}: PlanEditorProps) {
    return (
        <div className="flex flex-col gap-4 rounded-md border p-4">
            <div className="flex items-end gap-2">
                <Field className="flex-1">
                    <FieldLabel htmlFor={`${plan.id}-name`}>Plan</FieldLabel>
                    <Input
                        id={`${plan.id}-name`}
                        value={plan.name}
                        onChange={(e) =>
                            onChange({ ...plan, name: e.target.value })
                        }
                    />
                </Field>
                <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Duplicate plan"
                    onClick={onDuplicate}
                >
                    <CopyIcon />
                </Button>
                {onRemove ? (
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remove plan"
                        onClick={onRemove}
                    >
                        <Trash2Icon />
                    </Button>
                ) : null}
            </div>
            <div className="flex flex-col gap-4 sm:flex-row">
                <Field>
                    <FieldLabel htmlFor={`${plan.id}-supply`}>
                        Supply charge ($/day)
                    </FieldLabel>
                    <Input
                        id={`${plan.id}-supply`}
                        type="number"
                        min={0}
                        step={0.01}
                        value={plan.supplyCharge}
                        onChange={(e) =>
                            onChange({
                                ...plan,
                                supplyCharge: toNumber(e.target.valueAsNumber),
                            })
                        }
                    />
                </Field>
                <Field>
                    <FieldLabel htmlFor={`${plan.id}-controlled-load`}>
                        Controlled load (c/kWh)
                    </FieldLabel>
                    <Input
                        id={`${plan.id}-controlled-load`}
                        type="number"
                        min={0}
                        step={0.01}
                        value={plan.controlledLoadRate}
                        onChange={(e) =>
                            onChange({
                                ...plan,
                                controlledLoadRate: toNumber(
                                    e.target.valueAsNumber,
                                ),
                            })
                        }
                    />
                </Field>
            </div>
            <PeriodsEditor
                label="Usage rates"
                periods={plan.importPeriods}
                onChange={(importPeriods) =>
                    onChange({ ...plan, importPeriods })
                }
            />
            <PeriodsEditor
                label="Solar feed-in rates"
                periods={plan.feedInPeriods}
                onChange={(feedInPeriods) =>
                    onChange({ ...plan, feedInPeriods })
                }
            />
        </div>
    );
}

export { createPlan, PlanEditor };
