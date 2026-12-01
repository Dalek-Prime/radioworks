// SPDX-License-Identifier: MIT
// Copyright (c) 2026 The RadioFoundry Authors
// W2WFP: the clock's local time from GPS UTC (docs/spec/w2wfp.md 42): the hours from UTC and a daylight saving rule
#ifndef CLOCK_LOCAL_H
#define CLOCK_LOCAL_H
#include <stdbool.h>
#include <stdint.h>

typedef enum {
	CLOCK_DST_NONE,		// standard time all year
	CLOCK_DST_US,		// US and Canada: 2nd Sunday of March 02:00 local to 1st Sunday of November 02:00 local
	CLOCK_DST_EU,		// Europe: last Sunday of March to last Sunday of October, 01:00 UTC both
} clock_dst_t;

// Daylight saving time is in effect at this UTC moment: date ddmmyy (0: unknown, then never), time hhmmss, for a zone
// off_h hours from UTC in standard time
bool clock_dst_on(uint32_t ddmmyy, uint32_t hhmmss, int8_t off_h, clock_dst_t rule);
// The local time of day in minutes (0..1439) for that moment
uint16_t clock_local_minutes(uint32_t ddmmyy, uint32_t hhmmss, int8_t off_h, clock_dst_t rule);

#endif
