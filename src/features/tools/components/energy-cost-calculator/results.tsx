"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
    calculateDailyCosts,
    DailyCost,
    findCoverageErrors,
    formatCents,
    Plan,
} from "@/features/tools/lib/energy-cost";
import { DailyUsage } from "@/features/tools/lib/meter-data/usage";
import { CostGraph, PlanCosts } from "./graph";

const COMPARE = "compare";

function sum(costs: DailyCost[], value: (cost: DailyCost) => number) {
    return costs.reduce((total, cost) => total + value(cost), 0);
}

function usageCost(cost: DailyCost) {
    return Object.values(cost.periods).reduce((a, b) => a + b, 0);
}

type ResultsProps = {
    usage: DailyUsage[];
    plans: Plan[];
};

function Results({ usage, plans }: ResultsProps) {
    const [view, setView] = useState<string>(COMPARE);

    const validPlans = plans.filter(
        (plan) =>
            findCoverageErrors(plan.importPeriods).length === 0 &&
            findCoverageErrors(plan.feedInPeriods).length === 0,
    );
    const invalidPlans = plans.filter((plan) => !validPlans.includes(plan));
    const results: PlanCosts[] = validPlans.map((plan) => ({
        plan,
        costs: calculateDailyCosts(usage, plan),
    }));
    const totals = results.map(({ costs }) => sum(costs, (c) => c.total));
    const cheapest = Math.min(...totals);
    const hasCheapest = totals.filter((t) => t === cheapest).length === 1;
    const selected = results.find(({ plan }) => plan.id === view);
    const viewItems = [
        ...(results.length > 1
            ? [{ value: COMPARE, label: "Compare plans" }]
            : []),
        ...results.map(({ plan }) => ({ value: plan.id, label: plan.name })),
    ];
    const activeView =
        view === COMPARE && results.length > 1
            ? COMPARE
            : (selected?.plan.id ?? results[0]?.plan.id);

    return (
        <div className="flex flex-col gap-4">
            {invalidPlans.length > 0 ? (
                <p className="text-destructive text-sm">
                    Rates must cover all 24 hours without overlapping:{" "}
                    {invalidPlans.map((plan) => plan.name).join(", ")}
                </p>
            ) : null}
            {results.length > 0 ? (
                <>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Plan</TableHead>
                                <TableHead className="text-right">
                                    Usage
                                </TableHead>
                                <TableHead className="text-right">
                                    Controlled load
                                </TableHead>
                                <TableHead className="text-right">
                                    Supply
                                </TableHead>
                                <TableHead className="text-right">
                                    Feed-in
                                </TableHead>
                                <TableHead className="text-right">
                                    Total
                                </TableHead>
                                <TableHead className="text-right">
                                    Per day
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {results.map(({ plan, costs }) => {
                                const total = sum(costs, (c) => c.total);
                                return (
                                    <TableRow key={plan.id}>
                                        <TableCell className="flex items-center gap-2">
                                            {plan.name}
                                            {hasCheapest &&
                                            results.length > 1 &&
                                            total === cheapest ? (
                                                <Badge>Cheapest</Badge>
                                            ) : null}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {formatCents(sum(costs, usageCost))}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {formatCents(
                                                sum(
                                                    costs,
                                                    (c) => c.controlledLoad,
                                                ),
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {formatCents(
                                                sum(costs, (c) => c.supply),
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {formatCents(
                                                sum(costs, (c) => c.feedIn),
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right font-medium">
                                            {formatCents(total)}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {formatCents(total / costs.length)}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                    <Select
                        items={viewItems}
                        value={activeView}
                        onValueChange={(value) => setView(value ?? COMPARE)}
                    >
                        <SelectTrigger
                            aria-label="Graph view"
                            className="self-start"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {viewItems.map((item) => (
                                <SelectItem key={item.value} value={item.value}>
                                    {item.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <CostGraph
                        results={
                            activeView === COMPARE
                                ? results
                                : results.filter(
                                      ({ plan }) => plan.id === activeView,
                                  )
                        }
                    />
                </>
            ) : null}
        </div>
    );
}

export { Results };
