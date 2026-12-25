import { addDays, parse, startOfDay, toDay } from '../logic/dates';
import { now } from '../logic/clock';
import { read } from '../mocks/flags';
import type { AiCost, AiCosts } from '../types';

const JEV_USD = 0.00004;
const GPT_USD = 0.00014;

const cost = (messages: number, usd: number): AiCost => ({ costUsd: messages * usd, calls: messages, callsWithoutCost: 0 });

export const costs = {
  /** What paid AI models cost from one day to another, both included ("2026-12-25"). */
  get: (from: string, to: string): Promise<AiCosts> =>
    read(() => {
      const days: AiCosts['days'] = [];
      let messages = 0;
      // The mock team scored its leads every day but Friday, for the last 60 days
      for (let ago = 59; ago >= 0; ago -= 1) {
        const day = addDays(startOfDay(now()), -ago);
        const date = toDay(day);
        if (day.getDay() === 5 || date < from || date > to) continue;
        const read = 20 + (parse(date).getDate() * 7) % 30;
        messages += read;
        days.push({ date, ...cost(read, JEV_USD + GPT_USD), calls: read * 2 });
      }
      return {
        total: { ...cost(messages, JEV_USD + GPT_USD), calls: messages * 2 },
        models: messages
          ? [
              { model: 'openai/gpt-6-luna', ...cost(messages, GPT_USD) },
              { model: 'typesafe/jev-1.16', ...cost(messages, JEV_USD) },
            ]
          : [],
        days,
      };
    }),
};
