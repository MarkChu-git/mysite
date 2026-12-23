------------------------------- MODULE Visits -------------------------------
(***************************************************************************)
(* The protocol of src/server/spectrum-store.ts: visitors, days, D1 and    *)
(* the nightly clean-up.                                                   *)
(*                                                                         *)
(* D1 runs a batch as one transaction, so each batch is one action here    *)
(* and everything else can happen between two batches. The model test in   *)
(* tests/model drives the real code and the real SQL by the same rules.    *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Visitors, Wavelengths, LastDay, MaxRequests

VARIABLES
  today,
  counts,    \* [Wavelengths -> Nat], for good
  visits,    \* who left what, under a name made with a secret
  salts,     \* the secret of each day
  made,      \* how many secrets were ever made
  requests,  \* requests at work
  started,
  truth      \* what each visitor left last on each day; the server never sees this

vars == <<today, counts, visits, salts, made, requests, started, truth>>

NoSalt == 0

Init ==
  /\ today = 0
  /\ counts = [nm \in Wavelengths |-> 0]
  /\ visits = {}
  /\ salts = {}
  /\ made = 0
  /\ requests = {}
  /\ started = 0
  /\ truth = {}

\* A visitor can send a request while an earlier one is still at work.
Start(v, nm) ==
  /\ started < MaxRequests
  /\ started' = started + 1
  /\ requests' = requests \cup
       {[id |-> started', visitor |-> v, day |-> today, salt |-> NoSalt, nm |-> nm]}
  /\ UNCHANGED <<today, counts, visits, salts, made, truth>>

\* INSERT ... ON CONFLICT DO NOTHING, then SELECT, in one batch.
ReadSalt(r) ==
  /\ r.salt = NoSalt
  /\ IF \E s \in salts : s.day = r.day
       THEN UNCHANGED <<salts, made>>
       ELSE /\ made' = made + 1
            /\ salts' = salts \cup {[day |-> r.day, id |-> made']}
  /\ LET salt == (CHOOSE s \in salts' : s.day = r.day).id
     IN requests' = (requests \ {r}) \cup {[r EXCEPT !.salt = salt]}
  /\ UNCHANGED <<today, counts, visits, started, truth>>

\* The three statements that move a visitor's light, in one batch.
Commit(r) ==
  /\ r.salt # NoSalt
  /\ LET same == {x \in visits : x.visitor = r.visitor /\ x.salt = r.salt}
         taken == [nm \in Wavelengths |->
                     counts[nm] - Cardinality({x \in same : x.nm = nm})]
     IN /\ counts' = [taken EXCEPT ![r.nm] = @ + 1]
        /\ visits' = (visits \ same) \cup
             {[visitor |-> r.visitor, day |-> r.day, salt |-> r.salt, nm |-> r.nm]}
  /\ truth' = {t \in truth : t.visitor # r.visitor \/ t.day # r.day} \cup
                {[visitor |-> r.visitor, day |-> r.day, nm |-> r.nm]}
  /\ requests' = requests \ {r}
  /\ UNCHANGED <<today, salts, made, started>>

\* The Worker is stopped, or its answer is lost. Whatever a batch wrote stays.
Die(r) ==
  /\ requests' = requests \ {r}
  /\ UNCHANGED <<today, counts, visits, salts, made, started, truth>>

\* No request lives for a whole day, so it ends on the day it began or on the next.
Midnight ==
  /\ today < LastDay
  /\ \A r \in requests : r.day = today
  /\ today' = today + 1
  /\ UNCHANGED <<counts, visits, salts, made, requests, started, truth>>

\* Runs a little after midnight, but may come late, twice or not at all.
Forget ==
  /\ visits' = {x \in visits : x.day + 1 >= today}
  /\ salts' = {s \in salts : s.day + 1 >= today}
  /\ UNCHANGED <<today, counts, made, requests, started, truth>>

Next ==
  \/ \E v \in Visitors, nm \in Wavelengths : Start(v, nm)
  \/ \E r \in requests : ReadSalt(r) \/ Commit(r) \/ Die(r)
  \/ Midnight
  \/ Forget

Fairness ==
  /\ \A id \in 1..MaxRequests :
       WF_vars(\E r \in requests : r.id = id /\ (ReadSalt(r) \/ Commit(r)))
  /\ WF_vars(Forget)
  /\ WF_vars(Midnight)

Spec == Init /\ [][Next]_vars /\ Fairness

-----------------------------------------------------------------------------
\* LIGHT-01, LIGHT-02, LIGHT-08, LIGHT-09: each visitor counts once a day, for what they left last.
CountsAreTrue ==
  \A nm \in Wavelengths : counts[nm] = Cardinality({t \in truth : t.nm = nm})

\* LIGHT-05: on one day, one secret makes everybody's name.
OneSaltPerDay ==
  \A a, b \in salts : a.day = b.day => a = b

\* A name never means two different days.
NamesHoldForOneDay ==
  \A a, b \in visits : a.salt = b.salt => a.day = b.day

RECURSIVE Sum(_, _)
Sum(f, S) == IF S = {} THEN 0 ELSE LET x == CHOOSE x \in S : TRUE IN f[x] + Sum(f, S \ {x})

\* LIGHT-06: forgetting a visitor never takes light away.
LightIsForGood ==
  [][Sum(counts', Wavelengths) >= Sum(counts, Wavelengths)]_vars

\* LIGHT-06: what is older than yesterday is gone in the end.
OldIsForgotten ==
  <>[](\A x \in visits \cup salts : x.day + 1 >= LastDay)

\* Every request ends.
RequestsEnd ==
  \A id \in 1..MaxRequests : [](( \E r \in requests : r.id = id) => <>(\A r \in requests : r.id # id))
=============================================================================
