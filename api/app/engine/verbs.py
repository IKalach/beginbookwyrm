"""Bloom's revised taxonomy levels (Anderson & Krathwohl, 2001) and the measurable-verb checker (US-12)."""
import re

LEVELS = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"]
HIGHER_ORDER = {"Analyze", "Evaluate", "Create"}

MEASURABLE = {
    "Remember": ["identify", "list", "name", "recall", "define", "state"],
    "Understand": ["explain", "summarize", "interpret", "paraphrase", "describe", "classify"],
    "Apply": ["apply", "use", "demonstrate", "illustrate", "relate"],
    "Analyze": ["analyze", "compare", "contrast", "distinguish", "examine", "differentiate"],
    "Evaluate": ["evaluate", "judge", "justify", "argue", "assess", "critique", "defend"],
    "Create": ["create", "compose", "design", "propose", "construct", "write"],
}

VAGUE = ["understand", "know", "be aware of", "appreciate", "learn", "grasp", "be familiar with", "realize", "comprehend"]


def check_outcome(text: str, level: str) -> dict:
    """Return vague phrases found and measurable suggestions for the chosen level."""
    low = " " + text.lower() + " "
    found = [v for v in VAGUE if re.search(r"\b" + re.escape(v) + r"\b", low)]
    suggestions = MEASURABLE.get(level, MEASURABLE["Understand"])[:4]
    measurable = any(re.search(r"\b" + v + r"\b", low) for vs in MEASURABLE.values() for v in vs)
    return {"vague": found, "suggestions": suggestions, "ok": not found and measurable}


DEFAULT_DESCRIPTORS = {
    1: "Does not yet {verb} {topic}, or the response is unrelated to the text.",
    2: "Begins to {verb} {topic}, but the response is general or not tied to specific parts of the text.",
    3: "Can {verb} {topic} using specific details or quotations from the text.",
    4: "Meets Proficient and connects {topic} to other parts of the text or to the author's purpose.",
}


def default_descriptors(outcome_text: str) -> dict[int, str]:
    """Pre-fill the four rubric levels from an outcome such as 'Students will explain why ...'."""
    m = re.search(r"(?:students? will |will |to )?(\w+)\s+(.*)", outcome_text.strip().rstrip("."), re.I)
    verb, topic = (m.group(1).lower(), m.group(2)) if m else ("explain", "the main idea")
    if verb in ("students", "student"):
        verb, topic = "explain", outcome_text
    return {k: v.format(verb=verb, topic=topic) for k, v in DEFAULT_DESCRIPTORS.items()}


READING_GUIDES = {
    "short story": {"before": "Notice the title and who is telling the story.", "during": "Mark moments where a character's words and actions disagree.", "after": "Retell the plot in three sentences and name the turning point."},
    "novel": {"before": "Skim the chapter headings and recall what happened last time.", "during": "Track how the main character changes and why.", "after": "Write one sentence on what this chapter adds to the whole book."},
    "poem": {"before": "Read the poem aloud once without stopping.", "during": "Circle repeated words, images, and shifts in tone.", "after": "Say in your own words what the speaker feels and how you know."},
    "article": {"before": "Read the headline and first paragraph to find the main claim.", "during": "Underline the evidence the author gives for each point.", "after": "Decide whether the evidence supports the claim, and why."},
    "speech": {"before": "Find out who gave the speech, when, and to whom.", "during": "Mark repeated phrases and appeals to emotion, logic, or values.", "after": "Name the speaker's goal and the strongest line that serves it."},
    "primary source": {"before": "Identify the author, date, and purpose of the document.", "during": "Note what the author takes for granted and who is left out.", "after": "Compare the document with what you know about the period."},
    "chapter": {"before": "Recall where the last chapter left off and who was involved.", "during": "Note what changes for each character and what new problem appears.", "after": "Say how this chapter moves the whole story forward."},
    "book": {"before": "Look over the cover, back text, and table of contents.", "during": "Keep a short list of key events and characters per chapter.", "after": "Connect the ending to a theme that runs through the book."},
}


def guide_for(text_type: str) -> dict:
    return READING_GUIDES.get(text_type.lower(), READING_GUIDES["short story"])
