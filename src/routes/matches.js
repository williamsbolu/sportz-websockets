import { Router } from "express";
import { desc } from "drizzle-orm";
import { createMatchSchema, listMatchesQuerySchema } from "../validation/matches.js";
import { db } from "../db/db.js";
import { matches } from "../db/schema.js";
import { getMatchStatus } from "../utils/march-status.js";

export const matchRouter = Router();

const MAX_LIMIT = 100;

matchRouter.get('/', async (req, res) => {
    const parsed = listMatchesQuerySchema.safeParse(req.query);

    if (!parsed.success) {
        return res.status(400).json({
            details: parsed.error.issues,
            error: "Invalid query",
        })
    }

    const limit = Math.min(parsed.data.limit ?? 50, MAX_LIMIT)


    try {
        const data = await db.select().from(matches).orderBy(desc(matches.createdAt)).limit(limit);

        res.json({
            data,
        });
    } catch (e) {
        res.status(500).json({
            error: "Failed to list matches"
        });
    }

});

matchRouter.post('/', async (req, res) => {
    const parsed = createMatchSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({
            details: parsed.error.issues,
            error: "Invalid payload",
        })
    }

    const { data: { startTime, endTime, homeScore, awayScore, sport } } = parsed;

    try {
        const [event] = await db.insert(matches).values({
            ...parsed.data,
            startTime: new Date(startTime),
            endTime: new Date(endTime),
            homeScore: homeScore ?? 0,
            awayScore: awayScore ?? 0,
            status: getMatchStatus(startTime, endTime)
        }).returning();

        res.status(201).json({
            data: event
        });

        try {
            if (res.app.locals.broadcastMatchCreated) {
                res.app.locals.broadcastMatchCreated(event)
            }
        } catch (err) {
            console.error('Failed to broadcast match created event:', err);
        }
    } catch (e) {
        res.status(500).json({
            error: 'Failed to create match.',
        })
    }
});