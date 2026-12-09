"use client";

import { Bar } from "react-chartjs-2";
import {
    BarElement,
    CategoryScale,
    Chart as ChartJS,
    ChartData,
    ChartOptions,
    Legend,
    LinearScale,
    Title,
    Tooltip,
} from "chart.js";
import { cssVar } from "@/lib/colours";
import { DailyCost, formatCents, Plan } from "@/features/tools/lib/energy-cost";

ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend,
);

const CHART_COLOURS = [
    "--chart-1",
    "--chart-2",
    "--chart-3",
    "--chart-4",
    "--chart-5",
];

export type PlanCosts = {
    plan: Plan;
    costs: DailyCost[];
};

function chartColour(index: number) {
    return cssVar(CHART_COLOURS[index % CHART_COLOURS.length]);
}

function formatDay(date: string) {
    return new Date(`${date}T00:00`).toLocaleDateString("en-AU", {
        day: "numeric",
        month: "short",
    });
}

function toDollars(cents: number) {
    return Math.round(cents) / 100;
}

function compareData(results: PlanCosts[]): ChartData<"bar"> {
    return {
        labels: results[0].costs.map((cost) => formatDay(cost.date)),
        datasets: results.map(({ plan, costs }, index) => ({
            label: plan.name,
            data: costs.map((cost) => toDollars(cost.total)),
            backgroundColor: chartColour(index),
        })),
    };
}

function breakdownData({ plan, costs }: PlanCosts): ChartData<"bar"> {
    const periods = plan.importPeriods.map((period, index) => ({
        label: period.name,
        data: costs.map((cost) => toDollars(cost.periods[period.id])),
        backgroundColor: chartColour(index),
    }));
    const extras = [
        {
            label: "Controlled load",
            data: costs.map((cost) => toDollars(cost.controlledLoad)),
            backgroundColor: chartColour(periods.length),
        },
        {
            label: "Supply",
            data: costs.map((cost) => toDollars(cost.supply)),
            backgroundColor: cssVar("--muted-foreground"),
        },
        {
            label: "Feed-in credit",
            data: costs.map((cost) => toDollars(cost.feedIn)),
            backgroundColor: cssVar("--foreground"),
        },
    ];

    return {
        labels: costs.map((cost) => formatDay(cost.date)),
        datasets: [...periods, ...extras].map((dataset) => ({
            ...dataset,
            stack: plan.id,
        })),
    };
}

type CostGraphProps = {
    results: PlanCosts[];
};

function CostGraph({ results }: CostGraphProps) {
    const isComparison = results.length > 1;
    const totals = results[0].costs.map((cost) => cost.total);
    const textColour = cssVar("--muted-foreground");
    const gridColour = cssVar("--border");

    const options: ChartOptions<"bar"> = {
        responsive: true,
        plugins: {
            legend: { position: "top", labels: { color: textColour } },
            title: {
                display: true,
                color: textColour,
                text: isComparison
                    ? "Net cost per day"
                    : `${results[0].plan.name} cost per day`,
            },
            tooltip: {
                callbacks: {
                    label: (item) =>
                        `${item.dataset.label}: ${formatCents((item.parsed.y ?? 0) * 100)}`,
                    footer: (items) =>
                        isComparison || items.length === 0
                            ? ""
                            : `Net: ${formatCents(totals[items[0].dataIndex])}`,
                },
            },
        },
        scales: {
            x: {
                stacked: !isComparison,
                ticks: { color: textColour },
                grid: { color: gridColour },
            },
            y: {
                stacked: !isComparison,
                ticks: { color: textColour },
                grid: { color: gridColour },
                title: {
                    display: true,
                    text: "Cost ($)",
                    color: textColour,
                },
            },
        },
    };

    return (
        <Bar
            options={options}
            data={
                isComparison ? compareData(results) : breakdownData(results[0])
            }
        />
    );
}

export { CostGraph };
