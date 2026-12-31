// What the page says about light that was left, for every wavelength and however often a visitor
// tries. `src/domain/submission.ts` is turned into the functions that are used here.
include "../../src/domain/submission.dfy"

/// The page, the network and what the server keeps for this visitor.
datatype World = World(
  page: Submission,
  request: Option<int>,
  answer: Option<int>,
  // Requests that the page no longer waits for, and whether there ever was one.
  late: multiset<int>,
  wasLate: bool,
  stored: Option<int>,
  ever: set<int>
)

ghost predicate Init(w: World) {
  exists nm :: w == World(firstSubmission(nm), None, None, multiset{}, false, None, {})
}

ghost predicate Pick(w: World, v: World) {
  exists nm :: v == w.(page := nextSubmission(w.page, pick(nm)))
}

ghost predicate Send(w: World, v: World) {
  canSend(w.page) &&
  var page := nextSubmission(w.page, send);
  v == w.(page := page, request := page.sending)
}

ghost predicate Arrive(w: World, v: World) {
  w.request.Some? &&
  v == w.(request := None, answer := w.request, stored := w.request, ever := w.ever + {w.request.value})
}

ghost predicate Answered(w: World, v: World) {
  w.answer.Some? && v == w.(answer := None, page := nextSubmission(w.page, kept))
}

/// The server says no before it stores anything.
ghost predicate Refuse(w: World, v: World) {
  w.request.Some? &&
  exists problem :: v == w.(request := None, page := nextSubmission(w.page, refused(problem)))
}

/// The request or its answer is lost, or too slow. The page cannot tell which.
ghost predicate GiveUp(w: World, v: World) {
  (w.request.Some? || w.answer.Some?) &&
  var page := nextSubmission(w.page, refused(failed));
  if w.request.Some? then
    v == w.(request := None, page := page, late := w.late + multiset{w.request.value}, wasLate := true)
  else
    v == w.(answer := None, page := page)
}

ghost predicate ArriveLate(w: World, v: World) {
  exists nm :: nm in w.late &&
    v == w.(late := w.late - multiset{nm}, stored := Some(nm), ever := w.ever + {nm})
}

ghost predicate Next(w: World, v: World) {
  Pick(w, v) || Send(w, v) || Arrive(w, v) || Answered(w, v) || Refuse(w, v) || GiveUp(w, v) || ArriveLate(w, v)
}

/// LIGHT-07: the page never claims that light was kept when the server never kept it.
ghost predicate NeverLies(w: World) {
  w.page.kept.Some? ==> w.page.kept.value in w.ever
}

ghost predicate OneAtATime(w: World) {
  w.page.sending.None? <==> w.request.None? && w.answer.None?
}

/// What the page says is kept is what the server keeps. Only a late request can break this.
ghost predicate AgreesAtRest(w: World) {
  w.wasLate || w.page.sending.Some? || surelyKept(w.page).None? || surelyKept(w.page) == w.stored
}

ghost predicate Holds(w: World) {
  NeverLies(w) && OneAtATime(w) && AgreesAtRest(w)
}

/// What else has to be true for the promises to hold after the next step too.
ghost predicate Inv(w: World) {
  && Holds(w)
  && (w.request.Some? ==> w.answer.None? && w.request == w.page.sending)
  && (w.answer.Some? ==> w.answer == w.page.sending && w.answer.value in w.ever)
  && (!w.wasLate ==>
        && w.late == multiset{}
        && (w.answer.Some? ==> w.stored == w.answer)
        && (w.request.Some? && surelyKept(w.page).Some? ==> surelyKept(w.page) == w.stored))
}

ghost predicate IsHistory(worlds: seq<World>) {
  |worlds| > 0 && Init(worlds[0]) && forall i :: 0 <= i < |worlds| - 1 ==> Next(worlds[i], worlds[i + 1])
}

lemma StepKeepsInv(w: World, v: World)
  requires Inv(w) && Next(w, v)
  ensures Inv(v)
{
}

/// Whatever happens, and for however long.
lemma EveryHistoryHolds(worlds: seq<World>)
  requires IsHistory(worlds)
  ensures forall i :: 0 <= i < |worlds| ==> Inv(worlds[i])
{
  if |worlds| > 1 {
    var before := worlds[..|worlds| - 1];
    assert IsHistory(before);
    EveryHistoryHolds(before);
    assert Inv(before[|before| - 1]);
    StepKeepsInv(worlds[|worlds| - 2], worlds[|worlds| - 1]);
  }
}

/// LIGHT-09: whatever went wrong before, one more try that works is enough.
lemma OneGoodTryIsEnough(w: World, sent: World, arrived: World, done: World)
  requires Inv(w) && canSend(w.page)
  requires Send(w, sent) && Arrive(sent, arrived) && Answered(arrived, done)
  ensures surelyKept(done.page) == Some(w.page.pick)
  ensures done.stored == Some(w.page.pick)
  ensures !canSend(done.page)
{
}
