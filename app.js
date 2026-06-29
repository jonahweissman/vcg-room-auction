const countInput = document.querySelector("#count");
const rentInput = document.querySelector("#rent");
const matrix = document.querySelector("#matrix");
const resizeButton = document.querySelector("#resize");
const sampleButton = document.querySelector("#sample");
const calculateButton = document.querySelector("#calculate");
const error = document.querySelector("#error");
const results = document.querySelector("#results");
const resultsTemplate = document.querySelector("#results-template");

const sample = {
  people: ["Alex", "Maya", "Sam"],
  rooms: ["Small downstairs room", "Upstairs ensuite", "Upstairs bedroom"],
  rent: 6700,
  bids: [
    [1700, 3000, 2400],
    [1500, 2600, 2500],
    [1300, 2400, 2800],
  ],
};

function money(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: Math.abs(value % 1) > 0.005 ? 2 : 0,
  }).format(value);
}

function buildMatrix(data = null) {
  const n = data?.people.length ?? clampCount(countInput.value);
  countInput.value = n;
  if (data?.rent !== undefined) rentInput.value = data.rent;

  const people = data?.people ?? Array.from({ length: n }, (_, i) => `Roommate ${i + 1}`);
  const rooms = data?.rooms ?? Array.from({ length: n }, (_, i) => `Room ${i + 1}`);
  const bids = data?.bids ?? Array.from({ length: n }, () => Array.from({ length: n }, () => 1000));

  const table = document.createElement("table");
  table.className = "bid-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Roommate \\ Room</th>
        ${rooms.map((room, index) => `
          <th><input class="name-input room-name" data-room="${index}" value="${escapeHtml(room)}" aria-label="Room ${index + 1} name" /></th>
        `).join("")}
      </tr>
    </thead>
    <tbody>
      ${people.map((person, personIndex) => `
        <tr>
          <td>
            <div class="person-cell">
              <input class="name-input person-name" data-person="${personIndex}" value="${escapeHtml(person)}" aria-label="Roommate ${personIndex + 1} name" />
              <button class="visibility-toggle" type="button" data-toggle-person="${personIndex}" aria-label="Hide bids for ${escapeHtml(person)}" aria-pressed="false">${eyeIcon()}</button>
            </div>
          </td>
          ${rooms.map((_, roomIndex) => `
            <td>
              <input class="bid-input" type="number" min="0" step="1" value="${bids[personIndex][roomIndex]}" data-bid-person="${personIndex}" data-bid-room="${roomIndex}" aria-label="Bid by ${escapeHtml(person)} for room ${roomIndex + 1}" />
            </td>
          `).join("")}
        </tr>
      `).join("")}
    </tbody>
  `;

  matrix.replaceChildren(table);
  results.replaceChildren();
  error.textContent = "";
}

function clampCount(raw) {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return 4;
  return Math.min(8, Math.max(2, parsed));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function readInput() {
  const people = [...document.querySelectorAll(".person-name")].map(input => input.value.trim());
  const rooms = [...document.querySelectorAll(".room-name")].map(input => input.value.trim());
  const rent = Number.parseFloat(rentInput.value);
  const n = people.length;
  const bids = Array.from({ length: n }, () => Array(n).fill(0));

  for (const input of document.querySelectorAll(".bid-input")) {
    const person = Number(input.dataset.bidPerson);
    const room = Number(input.dataset.bidRoom);
    const bid = Number.parseFloat(input.value);
    if (!Number.isFinite(bid) || bid < 0) throw new Error("Every bid must be a non-negative number.");
    bids[person][room] = bid;
  }

  if (!Number.isFinite(rent) || rent < 0) throw new Error("Total rent must be a non-negative number.");
  if (people.some(name => !name) || rooms.some(name => !name)) throw new Error("Every roommate and room needs a name.");
  if (new Set(people).size !== people.length) throw new Error("Roommate names must be unique.");
  if (new Set(rooms).size !== rooms.length) throw new Error("Room names must be unique.");

  return { people, rooms, rent, bids };
}

function bestAssignment(bids, excludedPerson = null) {
  const n = bids.length;
  const people = Array.from({ length: n }, (_, i) => i).filter(i => i !== excludedPerson);
  const usedRooms = new Set();
  let bestValue = -Infinity;
  let best = [];

  function search(index, value, assignment) {
    if (index === people.length) {
      if (value > bestValue) {
        bestValue = value;
        best = [...assignment];
      }
      return;
    }

    const person = people[index];
    for (let room = 0; room < n; room += 1) {
      if (usedRooms.has(room)) continue;
      usedRooms.add(room);
      assignment.push({ person, room });
      search(index + 1, value + bids[person][room], assignment);
      assignment.pop();
      usedRooms.delete(room);
    }
  }

  search(0, 0, []);
  return { value: bestValue, assignment: best };
}

function runAuction(input) {
  const optimal = bestAssignment(input.bids);
  const assignedRoomByPerson = Array(input.people.length);
  for (const { person, room } of optimal.assignment) assignedRoomByPerson[person] = room;

  const derivations = input.people.map((_, person) => {
    const withoutPerson = bestAssignment(input.bids, person).value;
    const othersWithPerson = optimal.assignment
      .filter(pair => pair.person !== person)
      .reduce((sum, pair) => sum + input.bids[pair.person][pair.room], 0);
    return {
      withoutPerson,
      othersWithPerson,
      payment: withoutPerson - othersWithPerson,
    };
  });
  const payments = derivations.map(derivation => derivation.payment);

  const vcgTotal = payments.reduce((sum, payment) => sum + payment, 0);
  const adjustment = (input.rent - vcgTotal) / input.people.length;
  const finalPayments = payments.map(payment => payment + adjustment);

  return { optimal, assignedRoomByPerson, derivations, payments, vcgTotal, adjustment, finalPayments };
}

function renderResults(input, auction) {
  const fragment = resultsTemplate.content.cloneNode(true);
  fragment.querySelector("[data-total-value]").textContent = money(auction.optimal.value);

  const cards = fragment.querySelector("[data-assignment]");
  for (let person = 0; person < input.people.length; person += 1) {
    const room = auction.assignedRoomByPerson[person];
    const card = document.createElement("article");
    card.className = "assignment-card";
    card.innerHTML = `
      <b>${escapeHtml(input.people[person])}</b>
      <span>${escapeHtml(input.rooms[room])}</span>
      <strong>Reported value: ${money(input.bids[person][room])}</strong>
    `;
    cards.append(card);
  }

  const derivations = fragment.querySelector("[data-derivations]");
  const tbody = fragment.querySelector("[data-payments]");
  for (let person = 0; person < input.people.length; person += 1) {
    const room = auction.assignedRoomByPerson[person];
    const derivation = auction.derivations[person];
    const derivationCard = document.createElement("article");
    derivationCard.className = "derivation-card";
    derivationCard.innerHTML = `
      <h3>${escapeHtml(input.people[person])}</h3>
      <div class="derivation-equation" aria-label="VCG payment derivation for ${escapeHtml(input.people[person])}">
        <span><b>${money(derivation.withoutPerson)}</b><small>best others could get without ${escapeHtml(input.people[person])}</small></span>
        <em>−</em>
        <span><b>${money(derivation.othersWithPerson)}</b><small>others get in chosen assignment</small></span>
        <em>=</em>
        <span class="answer"><b>${money(derivation.payment)}</b><small>VCG payment</small></span>
      </div>
    `;
    derivations.append(derivationCard);

    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${escapeHtml(input.people[person])}</td>
      <td>${escapeHtml(input.rooms[room])}</td>
      <td>${money(auction.payments[person])}</td>
      <td>${money(auction.adjustment)}</td>
      <td><strong>${money(auction.finalPayments[person])}</strong></td>
    `;
    tbody.append(row);
  }

  fragment.querySelector("[data-vcg-total]").textContent = money(auction.vcgTotal);
  fragment.querySelector("[data-rent-target]").textContent = money(input.rent);
  fragment.querySelector("[data-adjustment]").textContent = money(auction.adjustment);
  results.replaceChildren(fragment);
}

function eyeIcon(hidden = false) {
  return hidden
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.5 5.3A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a12 12 0 0 1-2.7 3.8"/><path d="M6.2 6.9A12 12 0 0 0 2.5 12c1 2.5 4.5 7 9.5 7 1.3 0 2.5-.3 3.6-.8"/></svg>`
    : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7S18 19 12 19s-9.5-7-9.5-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
}

matrix.addEventListener("click", event => {
  const button = event.target.closest(".visibility-toggle");
  if (!button) return;

  const person = button.dataset.togglePerson;
  const hidden = button.getAttribute("aria-pressed") !== "true";
  const name = document.querySelector(`.person-name[data-person="${person}"]`)?.value.trim() || `Roommate ${Number(person) + 1}`;

  button.setAttribute("aria-pressed", String(hidden));
  button.setAttribute("aria-label", `${hidden ? "Show" : "Hide"} bids for ${name}`);
  button.innerHTML = eyeIcon(hidden);

  for (const input of document.querySelectorAll(`.bid-input[data-bid-person="${person}"]`)) {
    input.type = hidden ? "password" : "number";
    input.classList.toggle("is-hidden", hidden);
  }
});

resizeButton.addEventListener("click", () => buildMatrix());
sampleButton.addEventListener("click", () => buildMatrix(sample));
calculateButton.addEventListener("click", () => {
  try {
    error.textContent = "";
    const input = readInput();
    renderResults(input, runAuction(input));
  } catch (err) {
    results.replaceChildren();
    error.textContent = err.message;
  }
});

buildMatrix(sample);
