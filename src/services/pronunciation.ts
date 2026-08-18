export function speakWord(word: string, onState?: (speaking: boolean) => void) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    window.open(`https://www.youdao.com/result?word=${encodeURIComponent(word)}&lang=en`, "_blank", "noopener,noreferrer");
    return false;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = "en-US";
  utterance.rate = 0.88;
  utterance.onstart = () => onState?.(true);
  utterance.onend = utterance.onerror = () => onState?.(false);
  speechSynthesis.speak(utterance);
  return true;
}
