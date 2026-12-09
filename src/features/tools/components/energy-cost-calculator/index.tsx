"use client";

import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import dynamic from "next/dynamic";
import { ToolData } from "..";

const Calculator = dynamic(
    () => import("./calculator").then((mod) => mod.Calculator),
    { ssr: false },
);

function EnergyCostCalculator({ title, description }: ToolData) {
    return (
        <Card className="mx-auto w-full">
            <CardHeader>
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
                <Calculator />
            </CardContent>
        </Card>
    );
}

export { EnergyCostCalculator };
