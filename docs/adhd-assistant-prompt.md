Act as an expert Full-Stack Software Engineer and a UX Designer specialized in designing software for unmedicated ADHD brains (focusing on dopamine regulation, high-friction reduction, and executive dysfunction support). 

I need you to build a comprehensive productivity and habit-tracking dashboard called "The Goblin Killer." 

I want to build this as a local, browser-based web application. We will use HTML, CSS, and vanilla JavaScript (or React if you strongly recommend it for state management). The app must use IndexedDB or LocalStorage to persist data over months without requiring a backend server.

Before writing any code, I want you to review the following Product Requirements Document (PRD). Ask me any clarifying questions you need to ("grill me") before we begin building step-by-step.

use claude skill /ubiquitous-language

Have Feedback loops 
    -static types
    -browser acess
    -arbitrary tests

Use /tdd  Claude skill through out the process

Use /imporve-codebase-architecure to deepen modules ( Deep Modules (simple interface hides complexity )> shallow modules (not much info w/ complex interface))

/write-a-prd
/prd-to-issues



### 🎯 CORE PHILOSOPHY & ADHD UX PRINCIPLES
*   **The Goal:** To help an unmedicated ADHD brain rewire its dopamine baseline by making "doing hard things" (killing the goblin) visually rewarding, while making cheap dopamine (porn, junk media, video games) undesirable.
*   **Frictionless Entry:** The app must open instantly. No logins. 
*   **Visual Momentum:** ADHD brains suffer from "time blindness". The app must highly visualize past wins (heatmaps, streak counters, graphs) to prove that the user is capable of hard work.
*   **Anti-Distraction:** Dark mode by default (#121212). High contrast. No unnecessary animations.
*   **Environmental Mindset:** The UI must strategically display specific quotes at points of high friction (e.g., next to the Pomodoro timer, or when completing a hard task). Key quotes include: "Do you hate losing more than you hate the feeling of being uncomfortable?", "Kill the Goblin", and "Sitting still is the rep."

### ⚙️ REQUIRED FEATURES

**1. The "Goblin Kill" Tracker (Dopamine Engine)**
*   A centralized button grid to log hard things done in the moment (e.g., "Walked away from urge", "Ate in silence", "Did pull-ups", "Started work despite friction").
*   Must track total score, daily streaks, and display a GitHub-style activity heatmap showing consistency over the last 3 months.
*   When a button is clicked, there should be a satisfying visual/audio cue to replace the dopamine hit the user walked away from.

**2. Custom Pomodoro Engine**
*   A Pomodoro timer where work/break intervals are fully customizable.
*   Must feature a visual timer (like a shrinking circle or progress bar), not just numbers, as ADHD brains process time spatially.
*   Must log data: "Total Deep Work Minutes" saved per session and plotted on a weekly/monthly bar chart.
*   The core quotes should appear here while the timer is running to keep the user anchored.

**3. Frictionless Calendar Integration (iCal Link)**
*   Instead of dealing with complex Google API OAuth, the app will have an input field where the user pastes their private Google Calendar `.ics` (iCal) link.
*   The app will parse this link to fetch and display today's and tomorrow's schedule. 
*   Must allow the user to check off tasks or see their time-blocks directly in the dashboard.

**4. The "Day Before" Planning Module**
*   A daily checklist that forces the user to plan tomorrow, today. 
*   If the user doesn't complete the evening planning checklist, the app visually warns them the next morning.

**5. AI-Powered Weekly Review Engine (Past/Present/Future Framework)**
*   A dedicated screen that unlocks on weekends to conduct an articulate weekly review.
*   **Data Aggregation:** The app automatically pulls the past week's Pomodoro data, Goblin Kill stats, and completed calendar tasks.
*   **LLM Integration:** Provide an input field for an API key for a free/low-cost open-source LLM provider (like DeepSeek, Groq, or OpenRouter). 
*   **The AI Task:** The app sends the aggregated data to the LLM. The LLM acts as an executive function coach to generate a structured review:
    *   *Past Week Analysis:* What worked well? Where were the friction points based on the tracked data?
    *   *Present State:* A brain-dump section to clear the user's mind.
    *   *Future Week Plan:* The LLM suggests an articulate, prioritized plan and 3 primary targets for the upcoming week based on the user's calendar and past performance.

### 🛠️ DEVELOPMENT INSTRUCTIONS FOR CLAUDE
1.  **Acknowledge and Analyze:** Read these requirements and confirm you understand the psychology behind why this app is being built (rewiring dopamine, building distress tolerance).
2.  **Grill Me:** Ask me 3 to 5 highly specific questions about how I want to handle the `.ics` parsing, the LLM prompt structure, data storage limits, or UI layout before you write a single line of code.
3.  **Step-by-Step Execution:** Once I answer your questions, do NOT output all the code at once. We will build this modularly. Start with the project structure and the IndexedDB database setup. Wait for my approval before moving to the UI.