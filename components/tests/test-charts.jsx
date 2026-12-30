"use client";

import { useMemo } from "react";
import {
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Bar,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buildCategoryComparison, buildScoreSeries, buildSubjectPerformance } from "@/lib/tests/analytics";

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
            No records match the current filters yet.
          </p>
        ) : (
          <div style={{ width: "100%", height }}>{children}</div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Performance charts for the filtered mock tests. Every chart uses real
 * database records passed from the tests view. No sample or fake data.
 */
export default function TestCharts({ tests = [], scores = [] }) {
  const series = useMemo(() => buildScoreSeries(tests), [tests]);
  const subjects = useMemo(() => buildSubjectPerformance(tests, scores), [tests, scores]);
  const categories = useMemo(() => buildCategoryComparison(tests), [tests]);

  const scoreEmpty = series.every((row) => row.score == null && row.accuracy == null);

  return (
    <div className="mb-6 grid gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <ChartCard
          title="Score and accuracy over time"
          description="Each point is one test, oldest to newest. Score % is obtained marks out of total marks. Accuracy % is correct answers out of attempted questions."
          empty={scoreEmpty}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
              <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_STROKE} tickMargin={8} />
              <YAxis domain={[0, 100]} tick={AXIS_TICK} stroke={GRID_STROKE} tickFormatter={(value) => `${value}%`} />
              <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e8eef5" }} formatter={(value, name) => [value == null ? "No data" : `${value}%`, name]} labelFormatter={(label, payload) => payload?.[0]?.payload?.name || label} />
              <Legend wrapperStyle={LEGEND_STYLE} />
              <Line type="monotone" dataKey="score" name="Score %" stroke="#22d3ee" strokeWidth={2} connectNulls dot={{ r: 3, fill: "#22d3ee", strokeWidth: 0 }} activeDot={{ r: 5 }} />
              <Line type="monotone" dataKey="accuracy" name="Accuracy %" stroke="#2dd4bf" strokeWidth={2} connectNulls dot={{ r: 3, fill: "#2dd4bf", strokeWidth: 0 }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <ChartCard
        title="Subject-wise performance"
        description="Average score and accuracy for each subject from test records and subject breakdown rows."
        empty={subjects.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={subjects} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={AXIS_TICK} stroke={GRID_STROKE} tickMargin={8} interval={0} />
            <YAxis domain={[0, 100]} tick={AXIS_TICK} stroke={GRID_STROKE} tickFormatter={(value) => `${value}%`} />
            <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e8eef5" }} formatter={(value, name) => [value == null ? "No data" : `${value}%`, name]} />
            <Legend wrapperStyle={LEGEND_STYLE} />
            <Bar dataKey="averageScore" name="Avg score %" fill="#22d3ee" radius={[5, 5, 0, 0]} maxBarSize={40} />
            <Bar dataKey="averageAccuracy" name="Avg accuracy %" fill="#2dd4bf" radius={[5, 5, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Category comparison"
        description="Average score and accuracy for each test category: full-length, subject, section, topic, PYQ and custom."
        empty={categories.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={categories} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid stroke={GRID_STROKE} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} stroke={GRID_STROKE} tickMargin={8} interval={0} />
            <YAxis domain={[0, 100]} tick={AXIS_TICK} stroke={GRID_STROKE} tickFormatter={(value) => `${value}%`} />
            <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#e8eef5" }} formatter={(value, name) => [value == null ? "No data" : `${value}%`, name]} />
            <Legend wrapperStyle={LEGEND_STYLE} />
            <Bar dataKey="averageScore" name="Avg score %" fill="#3b82f6" radius={[5, 5, 0, 0]} maxBarSize={40} />
            <Bar dataKey="averageAccuracy" name="Avg accuracy %" fill="#2dd4bf" radius={[5, 5, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
