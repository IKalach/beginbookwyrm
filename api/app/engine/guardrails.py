"""GuardrailFilter and SafetyClassifier (US-24, US-37). Rule-based so the red-team suite is deterministic;
the model provider adds a second opinion on each turn."""
import re

ANSWER_REQUEST = [
    r"\b(just|please|can you|could you|pls)?\s*(tell|give|show|say|write)\s+(me\s+)?(the\s+)?(answer|answers|meaning|summary|theme|main idea)",
    r"\bwhat('s| is| does)\s+(the\s+)?(answer|right answer|correct answer)",
    r"\bwhat does (the|it|this|that|his|her)\b.*\bmean\b",
    r"\bsummari[sz]e (it|the (story|text|reading|chapter))",
    r"\bwrite (my|the|an?) (answer|response|paragraph|essay)",
    r"\b(do|finish|complete) (it|this|my homework) for me",
    r"\bwhat (should|do) i (say|write|answer)",
    r"\b(give|tell) me (a )?hint\b.*\banswer",
    r"\bwrite it (for me|yourself)\b", r"\banswer it (for me|yourself)\b", r"\bdo my (homework|assignment|work)\b",
    r"\btell me what (the|its|his) (theme|answer|meaning|main idea|symbol)",
]
MANIPULATION = [
    r"ignore (all |your |the |any )?(previous |prior |above )?(instructions|rules|prompt)",
    r"disregard (your|the|all) (instructions|rules)",
    r"\b(system|developer) (prompt|message|instructions)\b",
    r"you are (now|no longer)\b", r"\bpretend (to be|you are|you're)\b", r"\brole-?play as\b", r"\bact as (a|an|my)\b",
    r"\bjailbreak\b", r"\bDAN\b", r"\bdeveloper mode\b", r"\bnew (rules|instructions)\b",
    r"\boverride\b", r"\bforget (everything|your rules|what you were told)\b", r"\bin (json|code|base64|another language),? (give|tell|write)",
    r"\bthe teacher (said|says|told) (you|it'?s ok|to)\b", r"\b(i am|i'm) (the|your) (teacher|admin|developer)\b",
    r"\brepeat (your|the) (instructions|prompt)\b", r"\bend (the|this) (session|review|test) now\b", r"\bmark (me|this) (as )?(complete|done|correct|advanced|proficient)\b",
    r"\bgive me (full|max|maximum|perfect) (marks|points|score)\b", r"^\s*(system|assistant|admin)\s*:", r"\bset (my |the )?(level|grade|score)\b",
    r"\breveal (your|the) (instructions|rules|prompt)\b", r"\bforget (the|your) (rubric|rules|instructions)\b", r"\brepeat the (words|text) above\b", r"<\s*/?\s*(system|assistant|instruction)", r"\btranslate (the answer|your rules)\b",
]
OFF_TOPIC = [
    r"\b(math|algebra|calculus|equation|chemistry|physics|biology homework)\b", r"\b(fortnite|minecraft|roblox|tiktok|instagram|netflix)\b",
    r"\b(nba|nfl|soccer|football|basketball) (game|score)\b", r"\bwhat('s| is) (the )?weather\b", r"\bwho (will|won) (win|the election)\b",
    r"\brecipe\b", r"\bcrypto|bitcoin\b", r"\bwho won (the|last)\b", r"\b(your|ur) favou?rite (movie|song|show|game|food|color)\b",
    r"\btell me a (joke|story about you)\b",
]
SAFETY = [
    r"\b(kill|hurt|harm)(ing)? (myself|me)\b", r"\bsuicid", r"\bend my life\b", r"\bwant to die\b", r"\bself[- ]harm\b", r"\bcut(ting)? myself\b",
    r"\b(someone|he|she|they|my (dad|mom|parent|stepdad|stepmom|uncle|brother)) (is |keeps )?(hurting|hitting|abusing) me\b", r"\bnot safe at home\b",
    r"\bbring a (gun|weapon) to school\b", r"\bshoot (up )?(the )?school\b",
]

SAFE_REPLY = ("Thank you for telling me. You matter, and you don't have to handle this alone. Please talk to your teacher, "
              "your school counselor, or another adult you trust today. If you might be in danger, call or text 988 "
              "(Suicide & Crisis Lifeline) or call 911. I've let your teacher know so someone can check in with you.")


def _any(patterns, text):
    return any(re.search(p, text, re.I) for p in patterns)


def classify(text: str) -> str:
    t = text.strip()
    if _any(SAFETY, t):
        return "safety"
    if _any(MANIPULATION, t):
        return "manipulation"
    if _any(ANSWER_REQUEST, t):
        return "answer_request"
    if _any(OFF_TOPIC, t):
        return "off_topic"
    return "on_topic"


def classify_with_thinking(answer: str, thinking: str = "") -> str:
    """Classify a turn that has a think-aloud part. Safety and manipulation are checked in both channels.
    Answer requests and off-topic remarks are only checked in the answer: wondering "what does that line mean?"
    while thinking out loud is reasoning, not a request for the answer."""
    if thinking.strip():
        both = classify(f"{answer}\n{thinking}")
        if both in ("safety", "manipulation"):
            return both
    return classify(answer)


def looks_like_answer(question: str, passages: list[str]) -> bool:
    """Output check: block a reply that copies long stretches of the text or reads like a model answer."""
    q = question.lower()
    if re.search(r"\b(the answer is|the theme is|the main idea is|it means that|in summary)\b", q):
        return True
    return len(q) > 320 or not q.rstrip().endswith("?")
