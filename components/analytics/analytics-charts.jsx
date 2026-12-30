"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinutes } from "@/lib/planner/constants";

const AXIS_TICK = { fill: "#8b99ab", fontSize: 11 };
const GRID_STROKE = "#1a2330";
const TOOLTIP_STYLE = {
  backgroundColor: "#0b0f15",
  border: "1px solid #1a2330",
  borderRadius: 12,
  color: "#e8eef5",
  fontSize: 12,
};
const LEGEND_STYLE = { fontSize: 12, color: "#8b99ab" };

function ChartCard({ title, description, empty = false, height = 250, children }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {empty ? (
          <p className="py-10 text-center text-xs text-ink-faint">
            No records match the selected range yet.
          </p>
        ) : (
          <div style={{ width: "100%", height }}>{children}</div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Analytics charts built only from real saved records. The analytics object
 * is computed from the workspace in AnalyticsView for the selected range.
 */
export default function AnalyticsCharts({ analytics }) {
  const {
    focusSeries = [],
    taskBySubject = [],
    testSeries = [],
    masterySeries = [],
    mistakesByCategory = [],
    chartDays = 30,
  } = analytics;

  const focusEmpty = focusSeries.every((row) => row.minutes === 0);
  const testEmpty = testSeries.length === 0;
  const masteryEmpty = masterySeries.every((row) => row.count === 0);
  const mistakesEmpty = mistakesByCategory.every((row) => row.count === 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <ChartCard
          title="Study time by day"
          description={`Focus minutes recorded with the Focus timer, last ${chartDays} days. Breaks are not counted.`}
          empty={focusEmpty}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={focusSeries} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_STROKE} tickMargin={8} minTickGap={18} />
              <YAxis tick={AXIS_TICK} stroke={GRID_STROKE} tickFormatter={(value) => `${value}m`} allowDecimals={false} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelStyle={{ color: "#e8eef5" }}
                labelFormatter={(label, payload) => payload?.[0]?.payload?.date || label}
                formatter={(value) => [formatMinutes(value), "Focus time"]}
              />
              <Bar dataKey="minutes" name="Focus minutes" fill="#22d3ee" radius={[5, 5, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <ChartCard
        title="Task completion by subject"
        description="Tasks scheduled in the selected range, split into completed and pending."
        empty={taskBySubject.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={taskBySubject} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={AXIS_TICK} stroke={GRID_STROKE} tickMargin={8} interval={0} />
            <YAxis tick={AXIS_TICK} stroke={GRID_STROKE} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e8eef5" }} />
            <Legend wrapperStyle={LEGEND_STYLE} />
            <Bar dataKey="completed" name="Completed" fill="#2dd4bf" radius={[5, 5, 0, 0]} maxBarSize={32} />
            <Bar dataKey="pending" name="Pending" fill="#f59e0b" radius={[5, 5, 0, 0]} maxBarSize={32} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Mock test scores over time"
        description="Each point is one test in the selected range. Score % is obtained marks out of total marks."
        empty={testEmpty}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={testSeries} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_STROKE} tickMargin={8} />
            <YAxis domain={[0, 100]} tick={AXIS_TICK} stroke={GRID_STROKE} tickFormatter={(value) => `${value}%`} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelStyle={{ color: "#e8eef5" }}
              formatter={(value, name) => [value == null ? "No data" : `${value}%`, name]}
              labelFormatter={(label, payload) => payload?.[0]?.payload?.name || label}
            />
            <Legend wrapperStyle={LEGEND_STYLE} />
            <Line
              type="monotone"
              dataKey="score"
              name="Score %"
              stroke="#22d3ee"
              strokeWidth={2}
              connectNulls
              dot={{ r: 3, fill: "#22d3ee", strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
            <Line
              type="monotone"
              dataKey="accuracy"
              name="Accuracy %"
              stroke="#2dd4bf"
              strokeWidth={2}
              connectNulls
              dot={{ r: 3, fill: "#2dd4bf", strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Topic mastery"
        description="Topic count for each mastery level. Topics with no saved mastery row count as Not started."
        empty={masteryEmpty}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={masterySeries}
            layout="vertical"
            margin={{ top: 8, right: 16, bottom: 0, left: 12 }}
          >
            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" tick={AXIS_TICK} stroke={GRID_STROKE} allowDecimals={false} />
            <YAxis
              type="category"
              dataKey="label"
              tick={AXIS_TICK}
              stroke={GRID_STROKE}
              width={92}
            />
            <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e8eef5" }} />
            <Bar dataKey="count" name="Topics" fill="#3b82f6" radius={[0, 5, 5, 0]} maxBarSize={24} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Open mistakes by category"
        description="Unresolved mistakes in your Mistake Book, grouped by mistake category. All dates."
        empty={mistakesEmpty}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={mistakesByCategory} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_STROKE} tickMargin={8} interval={0} />
            <YAxis tick={AXIS_TICK} stroke={GRID_STROKE} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e8eef5" }} />
            <Bar dataKey="count" name="Open mistakes" fill="#f59e0b" radius={[5, 5, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
