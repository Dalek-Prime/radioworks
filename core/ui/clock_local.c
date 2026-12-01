// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// W2WFP: local time from GPS UTC (clock_local.h)
#include "clock_local.h"

// Days from 1970-01-01 to y-m-d (proleptic Gregorian; the civil-from-days algorithm run backward)
static int32_t days_from_civil(int32_t y, uint32_t m, uint32_t d)
{
	y -= m <= 2u;
	int32_t era = (y >= 0 ? y : y - 399) / 400;
	uint32_t yoe = (uint32_t)(y - era * 400);
	uint32_t doy = (153u * (m > 2u ? m - 3u : m + 9u) + 2u) / 5u + d - 1u;
	uint32_t doe = yoe * 365u + yoe / 4u - yoe / 100u + doy;
	return era * 146097 + (int32_t)doe - 719468;
}

// The day (days from 1970) of the n-th Sunday of month m (n 0: the last)
static int32_t sunday(int32_t y, uint32_t m, uint8_t n)
{
	if (n == 0) {
		int32_t last = days_from_civil(m == 12u ? y + 1 : y, m == 12u ? 1u : m + 1u, 1u) - 1;
		return last - ((last + 4) % 7);	// 1970-01-01 was a Thursday: (day + 4) % 7 is 0 on a Sunday
	}
	int32_t first = days_from_civil(y, m, 1u);
	return first + (7 - (first + 4) % 7) % 7 + 7 * (n - 1);
}

bool clock_dst_on(uint32_t ddmmyy, uint32_t hhmmss, int8_t off_h, clock_dst_t rule)
{
	uint32_t d = ddmmyy / 10000u, m = ddmmyy / 100u % 100u;
	if (rule == CLOCK_DST_NONE || ddmmyy == 0u || d < 1u || d > 31u || m < 1u || m > 12u) {
		return false;
	}
	int32_t y = 2000 + (int32_t)(ddmmyy % 100u);
	int32_t now = days_from_civil(y, m, d) * 1440 + (int32_t)(hhmmss / 10000u) * 60 + (int32_t)(hhmmss / 100u % 100u);
	int32_t start, end;
	if (rule == CLOCK_DST_US) {
		start = sunday(y, 3u, 2u) * 1440 + (2 - off_h) * 60;		// 02:00 standard time
		end = sunday(y, 11u, 1u) * 1440 + (2 - off_h - 1) * 60;	// 02:00 daylight time
	} else {
		start = sunday(y, 3u, 0u) * 1440 + 60;
		end = sunday(y, 10u, 0u) * 1440 + 60;
	}
	return now >= start && now < end;
}

uint16_t clock_local_minutes(uint32_t ddmmyy, uint32_t hhmmss, int8_t off_h, clock_dst_t rule)
{
	int32_t mins = (int32_t)(hhmmss / 10000u) * 60 + (int32_t)(hhmmss / 100u % 100u) + off_h * 60;
	if (clock_dst_on(ddmmyy, hhmmss, off_h, rule)) {
		mins += 60;
	}
	return (uint16_t)(((mins % 1440) + 1440) % 1440);
}
