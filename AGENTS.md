# AGENTS.md

## 1. Project Context

This repository contains an experimental AI tutoring system developed for a research project on children's mathematics learning.

Working paper title:

**Beyond Performance: Designing an AI Tutoring System with Adaptive Scaffolding Fading to Foster Genuine Math Learning in Children**

The study investigates whether progressively fading AI support as children develop competence can better foster independent mathematical learning than continuous AI assistance.

The target publication venue is ACM CHI.

The system already has an existing implementation. **Treat the existing codebase as the source of truth for what is currently implemented.** This document provides research context, intended design principles, and experimental constraints; it does not imply that every mechanism described below has already been implemented exactly as specified.

If the existing implementation differs from this document, **report the discrepancy before modifying the relevant behavior. Do not automatically rewrite the system to match this document without explicit instruction.**

---

## 2. Research Goal

The project distinguishes between two outcomes:

- **AI-assisted task performance**: how well children perform while AI support is available.
- **AI-free learning outcomes**: what children can independently understand, apply, transfer, and retain after AI support is removed.

The goal of the system is therefore NOT simply to maximize immediate task accuracy.

The central research question is whether AI support can help children learn while progressively transferring greater cognitive responsibility to the child.

The core design concept is:

**Adaptive Scaffolding Fading**

Conceptually:

**Higher AI support → Progressive fading → Greater child responsibility → Independent problem solving**

---

## 3. Mathematical Problem-Solving Process

The current research design structures each mathematical word problem into three stages:

### Step 1 — Understand Problem

The child reads the problem and identifies and organizes relevant information from the problem statement.

### Step 2 — Structure Solution

The child identifies the abstract mathematical relationship or solution structure before substituting concrete numerical values.

This stage is particularly important because the study aims to support mathematical reasoning rather than answer production alone.

### Step 3 — Calculate

The child performs the required calculations and produces the final answer.

When reviewing the existing implementation, determine how these three stages are currently represented in the code and UI rather than assuming that the implementation exactly matches this conceptual description.

---

## 4. AI Scaffolding Levels

The research design conceptualizes AI assistance as four levels of support.

### L1 — Full Support

The system provides concrete and instantiated guidance, including relevant numerical information.

Example:

> "You can add A's speed of 5 km/h and B's speed of 3 km/h."

### L2 — Partial Support

The system provides conceptual or structural guidance without directly supplying the numerical substitution.

Example:

> "You can add A's speed and B's speed."

### L3 — Minimal Support

The system provides only directional guidance, such as identifying the general problem type or reasoning direction.

Example:

> "Could this be a meeting problem?"

### L4 — No Support

The system provides no AI-generated hint for solving the problem.

Conceptually, progression from L1 to L4 represents:

**Decreasing AI cognitive contribution**

and

**Increasing child cognitive responsibility**

When inspecting or modifying the code, verify how these levels are actually implemented before assuming that their behavior matches these definitions.

---

## 5. Adaptive Scaffolding Fading

The intended system behavior is not simply to provide four static levels of assistance.

The research focuses on dynamically adjusting AI support according to children's developing competence.

The current design uses **Bayesian Knowledge Tracing (BKT)** as the primary approach for estimating mastery.

Relevant evidence may include:

- pre-test performance / initial mastery;
- answer correctness;
- consecutive correct responses;
- other performance evidence explicitly implemented in the current system.

Response time, help-seeking behavior, and reflection quality may be collected or analyzed as process measures, but **do not assume that they are currently part of the BKT mastery calculation unless this is explicitly implemented in the code.**

When reviewing the BKT implementation, identify:

- what knowledge component(s) are tracked;
- how initial mastery is determined;
- what observations update mastery;
- the current BKT parameters;
- mastery thresholds;
- conditions for fading support;
- conditions for maintaining or increasing support;
- whether consecutive correctness is handled inside or outside BKT;
- whether support level affects interpretation of correctness;
- whether adaptation occurs per problem, per step, or at another granularity.

Do not change BKT parameters, thresholds, or adaptation rules without explicit instruction.

---

## 6. Learner-Initiated Support Recovery

At support levels where additional assistance is available, children may use an:

**"I need more help"**

interaction to request stronger support.

Conceptually, the system therefore contains two directions of adaptation:

**System-initiated support fading →**

and

**← Learner-initiated support recovery**

This mechanism is intended to balance two risks:

- fading too slowly may reduce opportunities for independent reasoning;
- fading too quickly may remove necessary support before the child is ready.

When inspecting the code, determine exactly:

- which levels allow additional-help requests;
- whether a request moves support back exactly one level;
- whether the change applies to the current step, current problem, or subsequent problems;
- whether help requests influence mastery estimation;
- how help requests are logged.

Do not infer these behaviors from the conceptual framework; verify them in the implementation.

---

## 7. Reflection

After completing each problem, the intended learning flow includes a reflection prompt:

> "Can you explain in your own words how you solved the problem?"

The purpose of reflection is to encourage children to articulate and consolidate their mathematical reasoning rather than only produce a correct answer.

Reflection should conceptually be treated separately from answer correctness.

Unless explicitly implemented otherwise, do NOT assume that reflection quality is used to update BKT mastery or determine the next support level.

When reviewing the implementation, determine:

- how reflection responses are collected;
- whether responses are stored;
- whether AI processes or evaluates them;
- whether reflection affects subsequent adaptation;
- what reflection-related data are logged.

---

## 8. Experimental Conditions

The planned controlled study compares three learning conditions:

### Condition A — Adaptive Scaffolding Fading

Children use the experimental system in which AI support can progressively fade according to estimated competence.

### Condition B — Continuous AI Support

Children receive continuous AI assistance without the adaptive fading mechanism being evaluated in Condition A.

### Condition C — No AI Support

Children complete the learning activities without AI assistance.

The exact implementation of these conditions must be verified against the existing codebase.

**Experimental condition isolation is critical.**

Do not introduce functionality from one experimental condition into another unless explicitly instructed.

When changing shared components, check whether the modification unintentionally changes the experimental manipulation.

---

## 9. Study Assessments

The planned study includes:

1. an AI-free pre-test;
2. the learning intervention;
3. an immediate AI-free post-test;
4. an AI-free delayed assessment approximately two weeks later.

The study is intended to examine outcomes including:

- independent problem solving;
- knowledge transfer;
- retention;
- learning and problem-solving behaviors during the intervention.

Do not modify assessment content, scoring logic, experimental condition assignment, or assessment timing without explicit instruction.

---

## 10. Data Logging

Reliable experimental logging is a high priority.

When reviewing the existing system, identify what data are currently logged and where they are stored.

Potentially relevant measures include:

- participant/session identifier;
- experimental condition;
- problem identifier;
- problem-solving step;
- support level;
- answer correctness;
- number of attempts;
- mastery estimate;
- support-level transitions;
- "I need more help" requests;
- timestamps;
- response time;
- reflection responses;
- pre-test/post-test/delayed-test data where applicable.

This list describes potentially useful research data. It does NOT mean that every variable must automatically be added to the system.

Before adding or changing logging:

1. inspect the existing logging architecture;
2. report what is already recorded;
3. identify missing measures relevant to the requested research question;
4. wait for explicit instruction before making substantial changes.

Never silently remove, rename, overwrite, or change the semantics of existing experimental variables.

---

## 11. Response Time

Response time is currently being considered as a potential process measure.

Unless explicitly instructed otherwise:

- record existing timing behavior if already implemented;
- do not automatically incorporate response time into BKT;
- distinguish between total problem time and step-level time where possible;
- preserve timestamps that could allow timing measures to be reconstructed later.

Potentially useful timing measures include:

- total time per problem;
- time spent on each problem-solving step;
- time before first response;
- time before requesting additional help.

Any decision to use response time as an input to mastery estimation should be treated as a research-design change and discussed before implementation.

---

## 12. Code Modification Principles

When working in this repository:

### First inspect, then modify.

Before making substantial changes, understand the relevant existing implementation and identify the files, modules, functions, and data flows involved.

### Preserve experimental validity.

A seemingly minor UI, prompt, adaptation, or logging change may alter the experimental manipulation.

### Do not silently change research logic.

In particular, do not independently modify:

- AI support definitions;
- support fading rules;
- BKT parameters;
- mastery thresholds;
- experimental conditions;
- problem-solving stages;
- reflection behavior;
- assessment logic;
- participant assignment;
- experimental data semantics.

### Prefer minimal changes.

Avoid unnecessary refactoring immediately before or during data collection.

### Preserve reproducibility.

Research-critical behavior should be deterministic or traceable where appropriate. Important system decisions should be recoverable from logs.

### Report ambiguity.

If code behavior and the research description disagree, explain the discrepancy and ask before changing research-critical behavior.

---

## 13. Codebase Review Protocol

When first working with this repository, do NOT immediately modify the system.

First inspect the codebase and report:

1. overall architecture and technology stack;
2. main application entry points and modules;
3. implementation of the three-step problem-solving process;
4. implementation of the four AI support levels;
5. current support fading logic;
6. implementation of "I need more help";
7. implementation of reflection;
8. current BKT implementation and parameters;
9. experimental condition implementation;
10. current logging and data storage;
11. timing data currently available;
12. discrepancies between the implementation and this research description;
13. potential risks to experimental validity or data collection.

For each finding, reference the relevant file(s), class(es), function(s), or configuration.

Unless explicitly asked otherwise, **do not modify files during this initial audit.**

---

## 14. Current Research Principle

When making design or implementation decisions, keep the following principle in mind:

> The objective is not to maximize how much AI can help children solve the current problem, but to investigate how AI support can progressively enable children to solve future problems independently.

AI assistance should therefore be understood as temporary learning support rather than the final source of problem-solving ability.