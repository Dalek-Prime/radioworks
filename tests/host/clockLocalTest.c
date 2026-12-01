// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// W2WFP: the clock's local time and daylight saving rules (core/ui/clock_local.c, docs/spec/w2wfp.md 42)
#include <stdio.h>
#include "ui/clock_local.h"

static int failures;
#define CHECK(cond) do { if (!(cond)) { printf("FAIL %s:%d: %s\n", __FILE__, __LINE__, #cond); failures++; } } while (0)
#define HM(h, m) ((h) * 60 + (m))

int main(void)
{
	// New York, UTC-5: winter EST, summer EDT
	CHECK(clock_local_minutes(11226, 133500, -5, CLOCK_DST_US) == HM(8, 35));	// 2026-12-01 13:35Z: 08:35 EST
	CHECK(clock_local_minutes(10726, 123500, -5, CLOCK_DST_US) == HM(8, 35));	// 2026-07-01 12:35Z: 08:35 EDT
	CHECK(clock_local_minutes(10726, 123500, -5, CLOCK_DST_NONE) == HM(7, 35));	// no rule: standard all year
	CHECK(clock_local_minutes(11226, 23000, -5, CLOCK_DST_US) == HM(21, 30));	// the day before, locally
	// 2026: DST from Sunday 8 March 07:00Z (02:00 EST) to Sunday 1 November 06:00Z (02:00 EDT)
	CHECK(!clock_dst_on(80326, 65900, -5, CLOCK_DST_US));
	CHECK(clock_dst_on(80326, 70000, -5, CLOCK_DST_US));
	CHECK(clock_dst_on(11126, 55900, -5, CLOCK_DST_US));
	CHECK(!clock_dst_on(11126, 60000, -5, CLOCK_DST_US));
	CHECK(!clock_dst_on(10326, 120000, -5, CLOCK_DST_US));	// 1 March 2026 is a Sunday, the first: not yet
	// 2027: 14 March and 7 November; Pacific, UTC-8: 10:00Z and 09:00Z
	CHECK(!clock_dst_on(140327, 95900, -8, CLOCK_DST_US) && clock_dst_on(140327, 100000, -8, CLOCK_DST_US));
	CHECK(clock_dst_on(71127, 85900, -8, CLOCK_DST_US) && !clock_dst_on(71127, 90000, -8, CLOCK_DST_US));
	// Europe 2026: 29 March and 25 October at 01:00Z; London UTC+0, Berlin UTC+1
	CHECK(!clock_dst_on(290326, 5900, 0, CLOCK_DST_EU) && clock_dst_on(290326, 10000, 0, CLOCK_DST_EU));
	CHECK(clock_dst_on(251026, 5900, 1, CLOCK_DST_EU) && !clock_dst_on(251026, 10000, 1, CLOCK_DST_EU));
	CHECK(clock_local_minutes(10726, 120000, 1, CLOCK_DST_EU) == HM(14, 0));
	// No date from the GPS yet, or a bad one: standard time
	CHECK(clock_local_minutes(0, 123500, -5, CLOCK_DST_US) == HM(7, 35));
	CHECK(!clock_dst_on(1326, 123500, -5, CLOCK_DST_US));	// month 13
	// Far ahead of the offset: wraps
	CHECK(clock_local_minutes(10126, 233000, 14, CLOCK_DST_NONE) == HM(13, 30));
	printf("# clockLocalTest: %s\n", failures ? "FAILED" : "PASSED");
	return failures != 0;
}
