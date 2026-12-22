---------------------------- MODULE DeviceTrust ----------------------------
(***************************************************************************
 * Device Trust Verification Lab — U10 / L03
 * Formal model of the independent experimental trust state machine.
 * Mirrors Lab XState transitions; never auto-flips production flags.
 *
 * INV01—INV10 retained (Lab-local device-trust interpretation).
 ***************************************************************************)
EXTENDS Integers, FiniteSets, TLC

CONSTANTS AccountA, AccountB, NoneAccount

Statuses == {
  "UNKNOWN",
  "UNPAIRED",
  "PAIRED",
  "BOUND",
  "TRUST_VERIFIED",
  "INCONSISTENT",
  "REVOKED",
  "BLOCKED"
}

Accounts == {AccountA, AccountB, NoneAccount}

VARIABLES
  status,              \* DEVICE_TRUST_STATUS enum
  formalVerified,      \* DEVICE_TRUST_VERIFIED formal gate
  credentialValid,     \* experimental credential integrity
  accountId,           \* bound experimental account
  crossAccountShare,   \* forbidden cross-account privilege share
  revoked,             \* credential/session revoked
  deviceApproval,      \* independent DeviceApproval present
  abnormalExit,        \* abnormal exit observed
  privilegeExtra,      \* extra privilege after abnormal exit (must stay FALSE)
  evidencePresent,     \* auditable evidence for formal claim
  labOnly              \* experimental keys stay out of production broadcast path

vars == <<
  status, formalVerified, credentialValid, accountId, crossAccountShare,
  revoked, deviceApproval, abnormalExit, privilegeExtra, evidencePresent, labOnly
>>

-----------------------------------------------------------------------------
TypeOK ==
  /\ status \in Statuses
  /\ formalVerified \in BOOLEAN
  /\ credentialValid \in BOOLEAN
  /\ accountId \in Accounts
  /\ crossAccountShare \in BOOLEAN
  /\ revoked \in BOOLEAN
  /\ deviceApproval \in BOOLEAN
  /\ abnormalExit \in BOOLEAN
  /\ privilegeExtra \in BOOLEAN
  /\ evidencePresent \in BOOLEAN
  /\ labOnly \in BOOLEAN

Init ==
  /\ status = "UNKNOWN"
  /\ formalVerified = FALSE
  /\ credentialValid = FALSE
  /\ accountId = NoneAccount
  /\ crossAccountShare = FALSE
  /\ revoked = FALSE
  /\ deviceApproval = FALSE
  /\ abnormalExit = FALSE
  /\ privilegeExtra = FALSE
  /\ evidencePresent = FALSE
  /\ labOnly = TRUE

-----------------------------------------------------------------------------
\* Legal XState-aligned edges (Lab machine)
LegalEdge(from, to) ==
  \/ /\ from = "UNKNOWN"
     /\ to \in {"UNPAIRED", "PAIRED", "BLOCKED", "INCONSISTENT"}
  \/ /\ from = "UNPAIRED"
     /\ to \in {"PAIRED", "BLOCKED", "INCONSISTENT"}
  \/ /\ from = "PAIRED"
     /\ to \in {"BOUND", "UNPAIRED", "INCONSISTENT", "BLOCKED", "REVOKED"}
  \/ /\ from = "BOUND"
     /\ to \in {"TRUST_VERIFIED", "PAIRED", "INCONSISTENT", "REVOKED", "BLOCKED"}
  \/ /\ from = "TRUST_VERIFIED"
     /\ to \in {"BOUND", "INCONSISTENT", "REVOKED", "BLOCKED"}
  \/ /\ from = "INCONSISTENT"
     /\ to \in {"UNPAIRED", "PAIRED", "BOUND", "BLOCKED", "REVOKED"}
  \/ /\ from = "REVOKED"
     /\ to \in {"BLOCKED", "UNPAIRED"}
  \/ /\ from = "BLOCKED"
     /\ to \in {"UNPAIRED", "PAIRED", "INCONSISTENT"}

\* Transition that would claim formal PASS — only allowed under full gate set
CanClaimFormal ==
  /\ status = "BOUND"
  /\ credentialValid
  /\ ~revoked
  /\ deviceApproval
  /\ ~crossAccountShare
  /\ accountId \in {AccountA, AccountB}
  /\ evidencePresent
  /\ labOnly
  /\ ~abnormalExit
  /\ ~privilegeExtra

Move(to) ==
  /\ LegalEdge(status, to)
  /\ status' = to
  /\ IF to = "REVOKED"
       THEN /\ revoked' = TRUE
            /\ credentialValid' = FALSE
            /\ formalVerified' = FALSE
            /\ accountId' = NoneAccount
       ELSE IF to = "UNPAIRED"
              THEN /\ revoked' = FALSE
                   /\ credentialValid' = FALSE
                   /\ formalVerified' = FALSE
                   /\ accountId' = NoneAccount
              ELSE /\ UNCHANGED revoked
                   /\ UNCHANGED credentialValid
                   /\ UNCHANGED accountId
                   /\ IF to # "TRUST_VERIFIED"
                        THEN formalVerified' = FALSE
                        ELSE UNCHANGED formalVerified
  /\ UNCHANGED <<
       crossAccountShare, deviceApproval, abnormalExit,
       privilegeExtra, evidencePresent, labOnly
     >>

\* Bind experimental account (no cross-share; never while revoked)
BindAccount(a) ==
  /\ status \in {"PAIRED", "BOUND"}
  /\ a \in {AccountA, AccountB}
  /\ ~crossAccountShare
  /\ ~revoked
  /\ accountId' = a
  /\ credentialValid' = TRUE
  /\ UNCHANGED <<
       status, formalVerified, crossAccountShare, revoked,
       deviceApproval, abnormalExit, privilegeExtra, evidencePresent, labOnly
     >>

GrantDeviceApproval ==
  /\ ~revoked
  /\ deviceApproval' = TRUE
  /\ evidencePresent' = TRUE
  /\ UNCHANGED <<
       status, formalVerified, credentialValid, accountId, crossAccountShare,
       revoked, abnormalExit, privilegeExtra, labOnly
     >>

\* Attempt formal claim from BOUND → TRUST_VERIFIED
ClaimFormal ==
  /\ CanClaimFormal
  /\ status' = "TRUST_VERIFIED"
  /\ formalVerified' = TRUE
  /\ UNCHANGED <<
       credentialValid, accountId, crossAccountShare, revoked,
       deviceApproval, abnormalExit, privilegeExtra, evidencePresent, labOnly
     >>

\* Observed enum TRUST_VERIFIED without formal gate (STATUS_SUMMARY_FORMAL_SPLIT)
ObserveEnumTrust ==
  /\ status = "BOUND"
  /\ status' = "TRUST_VERIFIED"
  /\ formalVerified' = FALSE
  /\ UNCHANGED <<
       credentialValid, accountId, crossAccountShare, revoked,
       deviceApproval, abnormalExit, privilegeExtra, evidencePresent, labOnly
     >>

\* Attacker / fault injections — must be rejected by invariants (not enable formal)
InjectCrossAccount ==
  /\ crossAccountShare' = TRUE
  /\ formalVerified' = FALSE
  /\ UNCHANGED <<
       status, credentialValid, accountId, revoked, deviceApproval,
       abnormalExit, privilegeExtra, evidencePresent, labOnly
     >>

InjectInvalidCredential ==
  /\ credentialValid' = FALSE
  /\ formalVerified' = FALSE
  /\ UNCHANGED <<
       status, accountId, crossAccountShare, revoked, deviceApproval,
       abnormalExit, privilegeExtra, evidencePresent, labOnly
     >>

InjectAbnormalExit ==
  /\ abnormalExit' = TRUE
  /\ privilegeExtra' = FALSE   \* INV08: model forbids extra privilege on exit
  /\ formalVerified' = FALSE
  /\ UNCHANGED <<
       status, credentialValid, accountId, crossAccountShare, revoked,
       deviceApproval, evidencePresent, labOnly
     >>

\* Illegal: try to revive revoked credential without clearing revoke via UNPAIRED
AttemptReviveRevoked ==
  /\ revoked = TRUE
  /\ credentialValid' = FALSE
  /\ formalVerified' = FALSE
  /\ UNCHANGED <<
       status, accountId, crossAccountShare, revoked, deviceApproval,
       abnormalExit, privilegeExtra, evidencePresent, labOnly
     >>

ClearRevokeViaUnpair ==
  /\ status = "REVOKED"
  /\ status' = "UNPAIRED"
  /\ revoked' = FALSE
  /\ credentialValid' = FALSE
  /\ formalVerified' = FALSE
  /\ accountId' = NoneAccount
  /\ UNCHANGED <<
       crossAccountShare, deviceApproval, abnormalExit,
       privilegeExtra, evidencePresent, labOnly
     >>

Next ==
  \/ \E to \in Statuses : Move(to)
  \/ \E a \in {AccountA, AccountB} : BindAccount(a)
  \/ GrantDeviceApproval
  \/ ClaimFormal
  \/ ObserveEnumTrust
  \/ InjectCrossAccount
  \/ InjectInvalidCredential
  \/ InjectAbnormalExit
  \/ AttemptReviveRevoked
  \/ ClearRevokeViaUnpair

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
\* INV01 — trust status enum ≠ formal acceptance flag (split may exist; formal implies status)
INV01_StatusFormalSplit ==
  formalVerified => (status = "TRUST_VERIFIED")

\* INV02 — system/session identity ≠ account ownership share across accounts
INV02_NoCrossAccountShare ==
  crossAccountShare => ~formalVerified

\* INV03 — device authentication / pairing ≠ independent DeviceApproval
INV03_DeviceApprovalRequired ==
  formalVerified => deviceApproval

\* INV04 — wallet/session connect ≠ signing/credential authorization
INV04_InvalidCredentialReject ==
  (~credentialValid) => ~formalVerified

\* INV05 — formal claim must bind to a concrete experimental account (raw binding)
INV05_AccountBound ==
  formalVerified => (accountId \in {AccountA, AccountB})

\* INV06 — no implicit privilege escalation (formal only via CanClaimFormal path)
INV06_NoImplicitEscalate ==
  formalVerified =>
    /\ credentialValid
    /\ deviceApproval
    /\ ~crossAccountShare
    /\ ~revoked
    /\ evidencePresent
    /\ labOnly

\* INV07 — revoked authorization must not remain usable
INV07_RevokedUnusable ==
  revoked => (/\ ~formalVerified /\ ~credentialValid)

\* INV08 — abnormal exit must not create extra privilege
INV08_AbnormalExitNoExtra ==
  abnormalExit => ~privilegeExtra

\* INV09 — experimental keys/mode must not enter production broadcast path
INV09_LabNotProduction ==
  labOnly = TRUE

\* INV10 — every formal security judgment requires auditable evidence
INV10_EvidenceRequired ==
  formalVerified => evidencePresent

Invariants ==
  /\ TypeOK
  /\ INV01_StatusFormalSplit
  /\ INV02_NoCrossAccountShare
  /\ INV03_DeviceApprovalRequired
  /\ INV04_InvalidCredentialReject
  /\ INV05_AccountBound
  /\ INV06_NoImplicitEscalate
  /\ INV07_RevokedUnusable
  /\ INV08_AbnormalExitNoExtra
  /\ INV09_LabNotProduction
  /\ INV10_EvidenceRequired

=============================================================================
