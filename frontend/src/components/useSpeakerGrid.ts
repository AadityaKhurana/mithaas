import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { getSpeakerActivity, getSpeakerGrid, updateSpeakerGridSession, type SpeakerGridSession, type TranscriptTurn } from "./transcript";

const SHOW_DELAY_MS = 220;
const HIDE_DELAY_MS = 1100;
const COLLAPSE_MS = 180;

export function useSpeakerGrid(turns: TranscriptTurn[], columnCapacity: number) {
  const [clock, refreshActivity] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [session, setSession] = useState<SpeakerGridSession>();
  const activity = useMemo(() => getSpeakerActivity(turns, performance.now()), [turns, clock]);
  const { nextChangeAt } = activity;
  const shouldOpen = activity.active.length > columnCapacity;

  useEffect(() => {
    if (!Number.isFinite(nextChangeAt)) return;
    const timer = window.setTimeout(() => refreshActivity((value) => value + 1), Math.ceil(nextChangeAt - performance.now()));
    return () => window.clearTimeout(timer);
  }, [nextChangeAt]);

  useEffect(() => {
    if (shouldOpen === isOpen) return;
    const timer = window.setTimeout(() => setIsOpen(shouldOpen), shouldOpen ? SHOW_DELAY_MS : HIDE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [shouldOpen, isOpen]);

  useLayoutEffect(() => {
    if (isOpen) setSession((previous) => updateSpeakerGridSession(previous, activity));
  }, [isOpen, activity]);

  useEffect(() => {
    if (isOpen || !session) return;
    const timer = window.setTimeout(() => setSession(undefined), COLLAPSE_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen, session]);

  const grid = useMemo(() => session && getSpeakerGrid(turns, session), [turns, session]);
  return { grid, isOpen: isOpen && !!grid };
}
