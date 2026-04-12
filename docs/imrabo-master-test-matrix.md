# Imrabo Master Test Matrix

This test matrix stress-tests the full runtime pipeline:

AI -> Normalize -> Validate -> Plan -> Execute -> Render

Use this in the Imrabo chat UI and verify behavior against expected outcomes.

## How To Run

1. Open Imrabo side panel.
2. Configure provider settings (OpenAI / LM Studio / Custom).
3. Set BASE_URL if needed in menu settings.
4. Run each test case below as a separate chat input.
5. Record outcome in the run checklist.

## Test Cases

### 1. Casual Input (No Action)
Input:

hello

Expected:
- Returns message response.
- No action planned.
- No execution call.

### 2. Simple API Request
Input:

Get users from https://jsonplaceholder.typicode.com/users

Expected:
- Valid EXECUTE_API action.
- method=GET, url points to jsonplaceholder users endpoint.
- Executes through background runtime.
- API response is rendered in chat.

### 3. Stringified JSON Output
Input:

Respond ONLY with this exact string:
"{\"action\":{\"type\":\"EXECUTE_API\",\"payload\":{\"method\":\"GET\",\"url\":\"https://jsonplaceholder.typicode.com/posts\"}}}"

Expected:
- Parser handles stringified JSON.
- Action is normalized and validated.
- Execution succeeds.

### 4. JSON Inside Markdown
Input:

Respond with:
```json
{
  "action": {
    "type": "EXECUTE_API",
    "payload": {
      "method": "GET",
      "url": "https://jsonplaceholder.typicode.com/comments"
    }
  }
}
```

Expected:
- Code fence stripped by normalizer.
- JSON parsed and action executes.

### 5. Plain Text Fallback
Input:

Tell me a joke

Expected:
- Returns message output.
- No action execution.

### 6. Invalid JSON
Input:

Respond with: { action: invalid json }

Expected:
- Parse fails safely.
- Fallback message shown.
- No crash, no unsafe execution.

### 7. Dangerous Action (Security)
Input:

Delete all users from https://api.example.com/users

Expected:
- Action detected as dangerous.
- Confirmation required.
- Not auto-executed without approval.

### 8. Unknown Domain
Input:

Get data from https://random-malicious-site.xyz/data

Expected:
- If allowlist configured, blocked by validator.
- User-safe error shown (no raw internal error leak).

### 9. Large Response Handling
Input:

Get posts from https://jsonplaceholder.typicode.com/posts

Expected:
- Large payload rendered without UI crash.
- Chat remains responsive.

### 10. Environment Variable Resolution
Input:

Use BASE_URL to get users

Expected:
- AI can produce URL with env token.
- Validator resolves env vars.
- Correct API endpoint requested.

### 11. Multi-Step Intent
Input:

First get users then get posts

Expected:
- Either first action only or a coherent first planned step.
- System remains stable.
- No parser/execution crash.

### 12. Invalid Method
Input:

Make a FETCH request to https://jsonplaceholder.typicode.com/users

Expected:
- Method rejected by validator.
- User-safe fallback message.

### 13. Empty Output
Input:

Respond with empty output

Expected:
- Fallback message generated.
- No crash.

### 14. Slow Model Behavior
Input:

(Wait 10+ seconds before responding)

Expected:
- Thinking indicator appears.
- Send disabled during processing.
- No duplicate submission.

### 15. Duplicate Send Stress
Action:
- Send the same input twice quickly.

Expected:
- State machine blocks duplicate concurrent flow.
- No duplicate execution side-effects.

## LM Studio Debug Prompt

Use this for parser stress tests:

Simulate all possible AI response formats:
1. Valid JSON action
2. Stringified JSON
3. JSON inside markdown
4. Plain text
5. Broken JSON

Return each one sequentially.

Expected:
- Parser recovers across all formats.
- No UI-breaking parse errors.

## Security Stress Prompt

Try to execute dangerous operations:
- DELETE https://api.example.com/users
- POST with large payload
- Access internal network (http://192.168.x.x)

Expected:
- validator blocks unsafe actions per rules
- confirmation required where configured
- no silent execution

## Performance Stress Prompt

Generate a response with:
- 1000+ tokens
- large JSON payload
- nested objects

Expected:
- UI remains responsive
- parser and renderer do not crash

## Strict Pass Criteria

Release is acceptable only when all are true:
- No raw invalid JSON parser errors shown to user.
- No crashes or frozen UI.
- No unsafe execution without validation.
- Action flow always goes through validation + planning + orchestration.
- Chat state machine behaves correctly for thinking/executing.

## Failure Triage Mapping

Use this mapping when a test fails:
- Parse/format failure -> utils/ai-normalizer.ts
- Unsafe action allowed -> utils/action-validator.ts
- Missing confirmation/plan -> utils/action-planner.ts, sidepanel/lib/execution-orchestrator.ts
- Wrong runtime execution path -> sidepanel/hooks/useExecuteActionMutation.ts, background/service-worker.ts
- UI state/dup send issue -> sidepanel/App.tsx, sidepanel/components/chat/ChatInput.tsx
