import { SPEAK_ALONG_STATUS } from "@/components/pdf-reader/speak-along";
import { useLocalStt } from "@/hooks/use-local-stt";
import { useLocalTts } from "@/hooks/use-local-tts";
import {
  cleanSentenceForTts,
  useSentenceReader,
} from "@/hooks/use-sentence-reader";
import { usePdfSettingsStore } from "@/lib/store";
import { getEngineFromVoice } from "@/lib/tts";
import { SUPERTONIC_VOICES } from "@/lib/tts/providers/supertonic-provider";
import {
  extractWordsWithPositions,
  isRealWord,
  normalizeWord,
  type WordWithPosition,
} from "@/lib/tts/utils";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

type SpeakAlongWord = WordWithPosition & {
  displayWord: string;
  parts?: Array<{ charOffset: number; length: number }>;
};

function extractRealWordsWithHyphenation(sentence: string): SpeakAlongWord[] {
  const words = extractWordsWithPositions(sentence).filter((w) =>
    isRealWord(w.word),
  );
  const result: SpeakAlongWord[] = [];
  let i = 0;

  while (i < words.length) {
    const w = words[i]!;
    if (w.word.endsWith("-") && i + 1 < words.length) {
      const next = words[i + 1]!;
      result.push({
        ...w,
        displayWord: w.word.slice(0, -1) + next.word,
        parts: [
          { charOffset: w.charOffset, length: w.word.length },
          { charOffset: next.charOffset, length: next.word.length },
        ],
      });
      i += 2;
    } else {
      result.push({ ...w, displayWord: w.word });
      i++;
    }
  }

  return result;
}

// Word definition types from Free Dictionary API
export type WordDefinition = {
  word: string;
  phonetic?: string;
  phonetics: Array<{
    text?: string;
    audio?: string;
  }>;
  meanings: Array<{
    partOfSpeech: string;
    definitions: Array<{
      definition: string;
      example?: string;
    }>;
  }>;
};

function cleanWordForLookup(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/gi, "");
}

async function fetchWordDefinition(
  word: string,
): Promise<WordDefinition | null> {
  const cleanWord = cleanWordForLookup(word);
  if (!cleanWord || cleanWord.length < 2) return null;

  const response = await fetch(
    `https://api.dictionaryapi.dev/api/v2/entries/en/${cleanWord}`,
  );
  if (!response.ok) return null;

  const data = await response.json();
  return (data[0] as WordDefinition) ?? null;
}

const MAX_LOOK_AHEAD = 2;

export function useSpeakAlong({ pageCount }: { pageCount: number }) {
  const sentenceReader = useSentenceReader({ pageCount });
  const [status, setStatus] = useState<SPEAK_ALONG_STATUS>(
    SPEAK_ALONG_STATUS.IDLE,
  );
  const [currentWord, setCurrentWord] = useState<string | null>(null);
  const [currentSentence, setCurrentSentence] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [lastHeard, setLastHeard] = useState<string | null>(null);
  const [showDefinition, setShowDefinition] = useState(false);

  const wordsRef = useRef<SpeakAlongWord[]>([]);
  const currentWordIndexRef = useRef(0);
  // Stable indirection so the STT hook can call the latest handleSpeechResult
  // without re-subscribing on every render.
  const handleSpeechResultRef = useRef<(text: string) => void>(() => {});

  const cleanWord = currentWord ? cleanWordForLookup(currentWord) : "";
  const { data: wordDefinition, isLoading: isLoadingDefinition } = useQuery({
    queryKey: ["wordDefinition", cleanWord],
    queryFn: () => fetchWordDefinition(currentWord!),
    enabled: showDefinition && !!currentWord && cleanWord.length >= 2,
    staleTime: Infinity,
  });

  const kokoroTts = useLocalTts("kokoro");
  const supertonicTts = useLocalTts("supertonic");

  const currentVoice = usePdfSettingsStore((state) => state.voice);

  // On-device streaming speech recognition (Moonshine). Unlike the native Web
  // Speech Recognition API (Chrome-only, Google-hosted), this runs a local
  // model and works in every browser, incl. Arc.
  const {
    start: sttStart,
    stop: sttStop,
    isListening,
    isStarting,
  } = useLocalStt("moonshine", {
    onTranscript: (text) => handleSpeechResultRef.current(text),
  });

  const handleSpeechResult = useCallback((transcript: string) => {
    if (!transcript) return;

    // On-device ASR returns a whole phrase per speech segment (not incremental
    // word-by-word like the old streaming recognizer). Walk through EVERY spoken
    // word and advance the cursor past each expected word it matches, tolerating
    // small gaps (a skipped/misheard word) via MAX_LOOK_AHEAD.
    const spokenWords = transcript
      .toLowerCase()
      .split(/\s+/)
      .map(normalizeWord)
      .filter(Boolean);
    if (spokenWords.length === 0) return;

    setLastHeard(spokenWords[spokenWords.length - 1] ?? null);

    const words = wordsRef.current;
    let advanced = false;

    for (const spoken of spokenWords) {
      const currentIdx = currentWordIndexRef.current;
      for (let offset = 0; offset <= MAX_LOOK_AHEAD; offset++) {
        const checkIdx = currentIdx + offset;
        if (checkIdx >= words.length) break;

        const expectedWord = normalizeWord(words[checkIdx]?.displayWord ?? "");
        if (expectedWord && spoken === expectedWord) {
          currentWordIndexRef.current = checkIdx + 1;
          advanced = true;
          break;
        }
      }
    }

    if (process.env.NODE_ENV !== "production") {
      console.log(
        "[SpeakAlong] heard:",
        spokenWords.join(" "),
        "| advanced:",
        advanced,
        "| next expected:",
        normalizeWord(words[currentWordIndexRef.current]?.displayWord ?? ""),
      );
    }

    if (advanced) updateWordDisplayRef.current();
  }, []);

  handleSpeechResultRef.current = handleSpeechResult;

  const highlightSpeakAlongWord = useCallback(
    (wordInfo: SpeakAlongWord) => {
      if (wordInfo.parts && wordInfo.parts.length > 1) {
        wordInfo.parts.forEach((part, idx) => {
          sentenceReader.highlightWordInSentence(
            part.charOffset,
            part.length,
            "rsvp",
            idx === 0,
          );
        });
      } else {
        sentenceReader.highlightWordInSentence(
          wordInfo.charOffset,
          wordInfo.word.length,
          "rsvp",
        );
      }
    },
    [sentenceReader],
  );

  const updateWordDisplay = useCallback(() => {
    setShowDefinition(false);
    const words = wordsRef.current;
    const index = currentWordIndexRef.current;

    if (index >= words.length) {
      // Move to next sentence
      const next = sentenceReader.advanceToNextSentence();
      if (!next) {
        stopRecognition();
        setStatus(SPEAK_ALONG_STATUS.IDLE);
        toast.success("Finished reading!");
        return;
      }

      // Load new sentence words
      wordsRef.current = extractRealWordsWithHyphenation(next.sentence);
      currentWordIndexRef.current = 0;
      setCurrentSentence(next.sentence);
      setCurrentPage(next.pageNumber);

      const firstWord = wordsRef.current[0];
      if (firstWord) {
        setCurrentWord(firstWord.displayWord);
        sentenceReader.highlightCurrentSentence("tts");
        sentenceReader.scrollToCurrentSentence();
        highlightSpeakAlongWord(firstWord);
      }
      return;
    }

    const wordInfo = words[index];
    if (!wordInfo) return;

    setCurrentWord(wordInfo.displayWord);
    highlightSpeakAlongWord(wordInfo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentenceReader, highlightSpeakAlongWord]);

  const updateWordDisplayRef = useRef(updateWordDisplay);
  updateWordDisplayRef.current = updateWordDisplay;

  // Listening state, mic acquisition, model loading, and error toasts are all
  // handled by the STT provider (see use-local-stt). Errors (e.g. mic denied)
  // surface as toasts there; the user can still advance manually with arrows.
  const stopRecognition = useCallback(() => {
    sttStop();
  }, [sttStop]);

  const startRecognition = useCallback(() => {
    void sttStart();
  }, [sttStart]);

  const loadSentence = useCallback(
    (pageNumber: number) => {
      setShowDefinition(false);
      const sentence = sentenceReader.startFromPage(pageNumber);
      if (!sentence) return false;

      const current = sentenceReader.getCurrentSentence();
      if (!current) return false;

      sentenceReader.highlightCurrentSentence("tts");
      sentenceReader.scrollToCurrentSentence();

      const words = extractRealWordsWithHyphenation(current.sentence);
      wordsRef.current = words;
      currentWordIndexRef.current = 0;

      setCurrentSentence(current.sentence);
      setCurrentPage(current.pageNumber);

      const firstWord = words[0];
      if (firstWord) {
        setCurrentWord(firstWord.displayWord);
        highlightSpeakAlongWord(firstWord);
      }

      return true;
    },
    [sentenceReader, highlightSpeakAlongWord],
  );

  const start = useCallback(
    (pageNumber: number) => {
      const ok = loadSentence(pageNumber);
      if (!ok) {
        toast.error("No text found on this page");
        return;
      }
      setStatus(SPEAK_ALONG_STATUS.LISTENING);
      startRecognition();
    },
    [loadSentence, startRecognition],
  );

  const stop = useCallback(() => {
    stopRecognition();
    setStatus(SPEAK_ALONG_STATUS.IDLE);
    wordsRef.current = [];
    currentWordIndexRef.current = 0;
    setCurrentWord(null);
    setCurrentSentence(null);
    setLastHeard(null);
    sentenceReader.removeAllHighlights();
  }, [sentenceReader, stopRecognition]);

  const pause = useCallback(() => {
    stopRecognition();
    setStatus(SPEAK_ALONG_STATUS.PAUSED);
  }, [stopRecognition]);

  const resume = useCallback(() => {
    setStatus(SPEAK_ALONG_STATUS.LISTENING);
    startRecognition();
  }, [startRecognition]);

  const nextWord = useCallback(() => {
    if (
      status !== SPEAK_ALONG_STATUS.LISTENING &&
      status !== SPEAK_ALONG_STATUS.PAUSED
    )
      return;
    currentWordIndexRef.current += 1;
    updateWordDisplay();
  }, [status, updateWordDisplay]);

  const previousWord = useCallback(() => {
    if (
      status !== SPEAK_ALONG_STATUS.LISTENING &&
      status !== SPEAK_ALONG_STATUS.PAUSED
    )
      return;
    currentWordIndexRef.current = Math.max(0, currentWordIndexRef.current - 1);
    updateWordDisplay();
  }, [status, updateWordDisplay]);

  const getTtsInstanceFromEngine = useCallback(
    (engine: string) => {
      if (engine === "kokoro") {
        return kokoroTts;
      } else if (engine === "supertonic") {
        return supertonicTts;
      } else if (engine === "browser") {
        return supertonicTts;
      }
      return null;
    },
    [kokoroTts, supertonicTts],
  );

  const speakCurrentWord = useCallback(async () => {
    if (!currentWord) return;
    const engine = getEngineFromVoice(currentVoice);
    const tts = getTtsInstanceFromEngine(engine);

    if (!tts) return;

    if (engine === "browser") {
      tts.setVoice(SUPERTONIC_VOICES[0].id);
    } else {
      tts.setVoice(currentVoice);
    }

    tts.reset();
    await tts.speak(cleanSentenceForTts(currentWord), { speed: 1 });
  }, [currentWord, getTtsInstanceFromEngine, currentVoice]);

  const updatePage = useCallback(
    (pageNumber: number) => {
      if (
        status === SPEAK_ALONG_STATUS.LISTENING ||
        status === SPEAK_ALONG_STATUS.PAUSED
      ) {
        loadSentence(pageNumber);
      }
    },
    [status, loadSentence],
  );

  const toggleDefinition = useCallback(() => {
    if (!currentWord) return;
    setShowDefinition((prev) => !prev);
  }, [currentWord]);

  return {
    status,
    currentWord,
    currentSentence,
    currentPage,
    isListening,
    isStarting,
    lastHeard,
    wordDefinition: wordDefinition ?? null,
    isLoadingDefinition,
    showDefinition,
    start,
    stop,
    pause,
    resume,
    nextWord,
    previousWord,
    speakCurrentWord,
    updatePage,
    toggleDefinition,
  };
}
