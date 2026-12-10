---
name: describe-metric
description: Use when a line is added to public/data/charts.json, when a line on the timeline has no explanation in its side panel, or when asked to write, update or check what a metric means — какво е, как се измерва, по-добре ли е да расте или да пада, какво значи даден ред от финансовия отчет на „Топлофикация София“ (приходи, платено от клиентите, разходи за газ и персонал, печалба или загуба, натрупана загуба, задължения, дълг към „Булгаргаз“ и БЕХ, недостиг за плащанията до година, собствен капитал), какво мери топлопреносната мрежа (загуби на топлина, загуби от пробиви), „обяснение“ на линия от графиката, файл в public/data/metrics.
---

# Describe a metric

Write the Bulgarian text a reader sees at the bottom of the side panel, under the line's name, when they click a point of a line on the timeline. It tells them what the line is about, so it should stay true for years without anyone touching it.

## The file

`public/data/metrics/<id>.md`, one file per line, where `<id>` is the line's `id` in `public/data/charts.json` exactly as it stands.

| Line `id` | File |
|---|---|
| `toplofikacia-accumulated-loss` | `toplofikacia-accumulated-loss.md` |

The card (`detail-card-body`, via `src/app/services/metric-description.ts`) finds the file by that id alone, so nothing else needs registering. A line with no file shows no section. Check that the file is there before writing a new one, and update it instead.

## What goes here and what goes in `comment`

The line's `comment` in `charts.json` already says how the figures were taken: which report each year comes from, restated years, rows that were added together, one-off jumps. That stays there. The `.md` file says what the metric *is*, in words that do not depend on any year. Never copy the `comment` into it.

## The text

Write under 150 words of plain Bulgarian, for a reader with no accounting or economics. Spell out an abbreviation the first time it appears (МСФО, КЕВР), and use the terms the chart uses. Refer to the chart as „графиката“, never „линията“. Build it from paragraphs, with a bullet list when there are several parallel items and bold for a list item's label. Leave out headings and links: the card prints the line's name as the title, and the sources.

For a **line of a financial statement**, in this order:

1. What it is, in one or two sentences: which statement it is from (отчет за финансовото състояние, отчет за печалбата или загубата, отчет за паричните потоци), and whether it is a balance at 31 December or a sum over the year.
2. What goes into it, as the accounting standard defines it.
3. Whether higher or lower is better for the company, when that follows from the definition (a loss, a debt). If it depends, say on what. If nothing points either way, leave this part out.
4. For a figure the chart computes from two rows, what the difference means.

For a **price or other indicator** (a regulated price, the heat network's losses), in this order:

1. What it is and who sets or publishes it.
2. How it is measured: what it includes and excludes (taxes, transmission), and the unit as published.
3. Who pays it, and what it feeds into.
4. Any rule fixed in law about how it is set.

Say only what the line includes. Everything in the text describes what the metric is, so a reader never meets a list of what falls outside it.

Each statement should hold next year too. Describe definitions, rules and units, because the line itself carries the yearly numbers. A figure belongs in the text only when a law or standard fixes it. Keep a published unit as it is published. Stick to what the metric means, and leave judging the company, its managers or governments to the reader.

## Checking the facts

Every fact rests on one source you have read: the accounting standard (МСС/МСФО, as adopted in the EU) or the company's own annual report for a statement line, the regulator's or supplier's own pages for a price. Look in Bulgarian first, and at the official source before any media. Once each fact has its source, stop researching.

A claim you could not confirm stays out of the file. Remove it or reword it to what you did confirm, because a reader sees the file and never your notes.

Your reply to the user lists the sources, anything you left out and why, and any sentence that rests on your own reading of a source, so they can review it.
