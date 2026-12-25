/**
 * Designed built-in templates. Layout (headers, zones, axes, help) is
 * locked; notes, tables, kanban cards and timeline bars stay editable.
 */
import { C, kit } from "./template-kit.mjs";

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
/** First day of the current month and Monday of the current week (UTC). */
export function startDates(now = new Date()) {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const day = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return { month: iso(month), week: iso(day) };
}

/** Numbered circle used as a step marker. */
const step = (k, x, y, n, fill = C.green) =>
  k.shape("ellipse", x, y, 56, 56, String(n), {
    fill,
    stroke: fill,
    ink: C.white,
    bold: true,
    size: 24,
    align: "center",
    valign: "middle",
  });

/* ------------------------------------------------------------ Präsentieren */

// 16:9 slides fill a projector without black bars.
const SLIDE_W = 1600,
  SLIDE_H = 900,
  SLIDE_GAP = 120,
  ROW_GAP = 200,
  LABEL_W = 560,
  SLIDES_X = 680,
  SLIDES_Y = 440;

const editableText = (k, x, y, w, h, text, o) =>
  k.text(x, y, w, h, text, { ...o, lock: "none" });

const slideTitle = (title, sub) => (k, x, y) => {
  editableText(k, x + 120, y + 290, SLIDE_W - 240, 130, title, {
    size: 84,
    bold: true,
    align: "center",
    ink: C.deep,
  });
  editableText(k, x + 120, y + 470, SLIDE_W - 240, 60, sub, {
    size: 34,
    align: "center",
    ink: C.muted,
  });
};
const slideSection = (title, sub) => (k, x, y) => {
  editableText(k, x + 120, y + 320, SLIDE_W - 240, 130, title, {
    size: 96,
    bold: true,
    align: "center",
    ink: C.deep,
  });
  editableText(k, x + 120, y + 490, SLIDE_W - 240, 60, sub, {
    size: 32,
    align: "center",
    italic: true,
    ink: C.muted,
  });
};
const slideContent = (title, body) => (k, x, y) => {
  editableText(k, x + 100, y + 80, SLIDE_W - 200, 90, title, {
    size: 56,
    bold: true,
    ink: C.deep,
  });
  editableText(k, x + 100, y + 240, SLIDE_W - 200, 420, body, {
    size: 38,
    ink: C.ink,
  });
};

/**
 * One row per topic, slides from left to right; the presentation runs row
 * by row. Frames stay unlocked so slides can be moved, resized and added.
 */
function slideDeck(k, { title, subtitle, help, rows, filled }) {
  const longest = Math.max(...rows.map((r) => r.slides.length));
  k.header(
    title,
    subtitle,
    SLIDES_X + longest * (SLIDE_W + SLIDE_GAP) - SLIDE_GAP,
  );
  k.help(0, 190, LABEL_W, help);
  let order = 0;
  rows.forEach((row, r) => {
    const y = SLIDES_Y + r * (SLIDE_H + ROW_GAP);
    const label = k.text(0, y + SLIDE_H / 2 - 70, LABEL_W - 40, 70, row.label, {
      size: 48,
      bold: true,
      ink: C.deep,
    });
    if (row.hint)
      k.group(
        label,
        k.text(0, y + SLIDE_H / 2 + 10, LABEL_W - 40, 40, row.hint, {
          size: 18,
          italic: true,
          ink: C.muted,
        }),
      );
    row.slides.forEach((slide, c) => {
      const x = SLIDES_X + c * (SLIDE_W + SLIDE_GAP);
      k.frame(x, y, SLIDE_W, SLIDE_H, slide.name, {
        color: slide.color ?? C.white,
        lock: "none",
        order: order++,
        ...(filled && slide.notes ? { description: slide.notes } : {}),
      });
      if (filled && slide.fill) slide.fill(k, x, y);
    });
  });
}

const deckHelp = [
  "Eine Zeile = ein Thema, Folien von links nach rechts",
  "Folie auswählen → „Folie danach einfügen“",
  "Nach dem Umstellen: Rahmenübersicht → „Nach Anordnung sortieren“",
  "Rahmen präsentieren – Notizen stehen in der Referentenansicht",
];

function topicRows() {
  const topic = (n, color) => ({
    label: `Thema ${n}`,
    hint: "Abschnittsfolie, dann Inhalte",
    slides: [
      {
        name: `Thema ${n}`,
        color,
        fill: slideSection(`Thema ${n}`, "Worum es in diesem Abschnitt geht"),
        notes: "Überleitung: Warum ist dieses Thema wichtig?",
      },
      ...[1, 2, 3].map((s) => ({
        name: `Thema ${n} · Folie ${s}`,
        fill: slideContent(
          "Folientitel",
          "• Kernaussage in einem Satz\n• Beleg, Zahl oder Beispiel\n• Was folgt daraus?",
        ),
        notes:
          "Eine Botschaft pro Folie. Notizen hier in der Rahmenübersicht ergänzen.",
      })),
    ],
  });
  return [
    {
      label: "Start",
      hint: "Titel und Überblick",
      slides: [
        {
          name: "Titelfolie",
          color: C.mint,
          fill: slideTitle("Titel der Präsentation", "Name · Anlass · Datum"),
          notes:
            "Begrüßen, sich vorstellen und das Ziel des Vortrags in einem Satz nennen.",
        },
        {
          name: "Agenda",
          fill: slideContent(
            "Agenda",
            "1. Thema 1\n2. Thema 2\n3. Thema 3\n4. Zusammenfassung und Fragen",
          ),
          notes: "Kurz den Ablauf zeigen, damit alle wissen, was kommt.",
        },
      ],
    },
    topic(1, C.mint),
    topic(2, C.lilac),
    topic(3, C.peach),
    {
      label: "Abschluss",
      hint: "Ergebnis und Dank",
      slides: [
        {
          name: "Zusammenfassung",
          fill: slideContent(
            "Das Wichtigste in Kürze",
            "• Erkenntnis 1\n• Erkenntnis 2\n• Nächster Schritt",
          ),
          notes: "Die drei Kernbotschaften wiederholen.",
        },
        {
          name: "Danke & Fragen",
          color: C.mint,
          fill: slideTitle("Vielen Dank!", "Fragen und Diskussion · Kontakt"),
          notes:
            "Zu Fragen einladen; QR-Code zum Mitverfolgen ggf. noch einmal zeigen.",
        },
      ],
    },
  ];
}

function presentationTopics(k) {
  slideDeck(k, {
    title: "Präsentation nach Themen",
    subtitle:
      "Titel und Agenda, drei Themen mit Abschnitts- und Inhaltsfolien, Abschluss – Zeile für Zeile präsentiert.",
    help: deckHelp,
    rows: topicRows(),
    filled: true,
  });
}
function presentationTopicsEmpty(k) {
  slideDeck(k, {
    title: "Präsentation nach Themen – nur Rahmen",
    subtitle:
      "Leere 16:9-Folien in Zeilen: Start, drei Themen, Abschluss. Inhalte frei gestalten.",
    help: deckHelp,
    rows: topicRows(),
    filled: false,
  });
}
function shortTalkRows() {
  return [
    {
      label: "Kurzvortrag",
      hint: "Fünf Folien, ca. 5 Minuten",
      slides: [
        {
          name: "Titel",
          color: C.mint,
          fill: slideTitle("Worum geht es?", "Name · Datum"),
          notes: "Thema und Ziel in einem Satz.",
        },
        {
          name: "Ausgangslage",
          fill: slideContent(
            "Ausgangslage",
            "• Was ist heute so?\n• Wer ist betroffen?\n• Warum jetzt?",
          ),
          notes: "Das Problem greifbar machen – mit einem Beispiel.",
        },
        {
          name: "Idee",
          fill: slideContent(
            "Unsere Idee",
            "• Was schlagen wir vor?\n• Wie funktioniert es?",
          ),
          notes: "Die Lösung einfach erklären.",
        },
        {
          name: "Nutzen",
          fill: slideContent(
            "Was bringt es?",
            "• Nutzen für die Zielgruppe\n• Aufwand und Ressourcen\n• Woran wir Erfolg messen",
          ),
          notes: "Konkrete Wirkung und Aufwand nennen.",
        },
        {
          name: "Nächste Schritte",
          color: C.mint,
          fill: slideContent(
            "Nächste Schritte",
            "• Was wir brauchen\n• Wer macht was bis wann\n• Vielen Dank – Fragen?",
          ),
          notes: "Mit einer klaren Bitte oder Entscheidung abschließen.",
        },
      ],
    },
  ];
}
function shortTalk(k) {
  slideDeck(k, {
    title: "Kurzvortrag",
    subtitle:
      "Fünf Folien von der Ausgangslage bis zu den nächsten Schritten – für Pitch, Vorstellung oder Bericht.",
    help: deckHelp,
    rows: shortTalkRows(),
    filled: true,
  });
}
function shortTalkEmpty(k) {
  slideDeck(k, {
    title: "Kurzvortrag – nur Rahmen",
    subtitle:
      "Fünf leere 16:9-Folien in einer Zeile. Weitere Folien jederzeit einfügen.",
    help: deckHelp,
    rows: shortTalkRows(),
    filled: false,
  });
}

/* ---------------------------------------------------------------- Workshop */

function workshopAgenda(k) {
  k.header(
    "Workshop-Ablauf",
    "Ziele klären, Ablauf planen und im moderierten Modus Schritt für Schritt durchführen.",
    2000,
  );
  k.help(0, 190, 560, [
    "Ziele und Ergebnisse festhalten",
    "Ablauftabelle mit Zeiten füllen",
    "Rahmen im Agenda-Bereich anpassen",
    "Moderation starten: Rahmen = Schritte",
  ]);
  const goals = k.zone(0, 400, 560, 300, "Ziele des Workshops", C.mint, {
    hint: "Was soll am Ende erreicht sein?",
  });
  k.note(goals.x + 20, goals.y + 100, "Ergebnis 1 …", C.white, {
    w: 250,
    h: 160,
  });
  k.note(goals.x + 290, goals.y + 100, "Ergebnis 2 …", C.white, {
    w: 250,
    h: 160,
  });
  const park = k.zone(0, 730, 560, 250, "Themenspeicher", C.sand, {
    hint: "Wichtiges, das gerade nicht passt",
    dash: "dashed",
    stroke: "#d8c8a8",
  });
  k.note(park.x + 20, park.y + 100, "Später klären: …", C.yellow, {
    w: 250,
    h: 140,
  });
  k.table(
    620,
    190,
    [
      ["Zeit", "Block", "Methode", "Material", "Wer"],
      ["09:00", "Ankommen & Check-in", "Stimmungsrunde", "Board", ""],
      ["09:15", "Input", "Kurzvortrag", "Folien", ""],
      ["09:45", "Gruppenarbeit", "Kleingruppen", "Notizen", ""],
      ["10:30", "Ergebnisse", "Galerie", "Board", ""],
      ["11:00", "Abschluss", "Blitzlicht", "", ""],
    ],
    {
      widths: [140, 400, 340, 280, 220],
      colors: [
        ["", "", "", "", ""],
        [C.mintLight, "", "", "", ""],
        [C.blueLight, "", "", "", ""],
        [C.peachLight, "", "", "", ""],
        [C.lilacLight, "", "", "", ""],
        [C.mintLight, "", "", "", ""],
      ],
    },
  );
  const blocks = [
    ["Ankommen", 15, "Begrüßen, Ziel nennen, kurze Stimmungsrunde.", C.mint],
    ["Input", 30, "Impuls geben und Fragen sammeln.", C.blue],
    ["Gruppenarbeit", 45, "In Gruppen Ideen und Lösungen erarbeiten.", C.peach],
    ["Ergebnisse", 30, "Gruppen stellen vor, alle ergänzen.", C.lilac],
    ["Abschluss", 15, "Vereinbarungen und Blitzlicht.", C.mint],
  ];
  blocks.forEach(([title, minutes, description, color], i) => {
    const x = 620 + i * 280;
    k.frame(x, 560, 260, 420, `${i + 1} ${title}`, {
      order: i,
      minutes,
      description,
    });
    k.group(
      step(k, x + 20, 620, i + 1),
      k.text(x + 86, 616, 160, 70, `${minutes} Minuten`, {
        size: 16,
        bold: true,
        ink: C.muted,
        valign: "middle",
      }),
    );
    k.text(x + 20, 690, 220, 90, description, {
      size: 15,
      italic: true,
      ink: C.muted,
    });
    k.note(x + 20, 800, "Notiz …", color, { w: 220, h: 140, size: 16 });
  });
}

function checkin(k) {
  k.header(
    "Check-in & Erwartungen",
    "Gut ankommen: Stimmung zeigen, Erwartungen teilen und Spielregeln vereinbaren.",
    1800,
  );
  const mood = k.zone(
    0,
    190,
    1800,
    320,
    "Wie komme ich heute an?",
    C.blueLight,
    {
      hint: "Setzt eine kleine Notiz oder einen Punkt unter die passende Stimmung.",
    },
  );
  [
    ["Voller Energie", C.lime],
    ["Gut dabei", C.mint],
    ["Geht so", C.yellow],
    ["Etwas müde", C.peach],
    ["Kopf noch woanders", C.rose],
  ].forEach(([label, fill], i) =>
    k.shape("ellipse", mood.x + 40 + i * 350, mood.y + 110, 310, 100, label, {
      fill,
      stroke: fill,
      bold: true,
      align: "center",
      valign: "middle",
      size: 20,
    }),
  );
  const zones = [
    [
      "Das erwarte ich",
      C.mint,
      "Was soll heute passieren?",
      "Klare nächste Schritte",
    ],
    [
      "Das befürchte ich",
      C.peach,
      "Was soll nicht passieren?",
      "Zu lange Diskussionen",
    ],
    [
      "Das bringe ich ein",
      C.lilac,
      "Wissen, Erfahrung, Energie",
      "Erfahrung aus Projekt X",
    ],
  ];
  zones.forEach(([title, fill, hint, sample], i) => {
    const z = k.zone(i * 610, 550, 580, 520, title, fill, { hint });
    k.note(z.x + 20, z.y + 110, sample, C.white, { w: 250, h: 150 });
    k.note(z.x + 300, z.y + 110, "…", C.white, { w: 250, h: 150 });
  });
  const rules = k.zone(0, 1110, 1800, 260, "Unsere Spielregeln", C.sand, {
    hint: "Gemeinsam ergänzen und zu Beginn bestätigen.",
  });
  [
    "Ausreden lassen",
    "Handy lautlos",
    "Fragen sind willkommen",
    "Pausen einhalten",
    "Vertrauliches bleibt hier",
  ].forEach((text, i) =>
    k.note(rules.x + 20 + i * 356, rules.y + 100, text, C.yellow, {
      w: 330,
      h: 120,
      align: "center",
      valign: "middle",
    }),
  );
}

function retroSailboat(k) {
  k.header(
    "Retrospektive: Segelboot",
    "Was treibt uns an, was bremst uns, welche Risiken sehen wir – und wohin wollen wir?",
    2000,
  );
  // Sea and sky
  const sky = k.shape("box", 0, 190, 1400, 470, "", {
    fill: C.blueLight,
    stroke: C.blueLight,
    z: 400,
  });
  const sea = k.shape("box", 0, 660, 1400, 440, "", {
    fill: "#a9d3f5",
    stroke: "#a9d3f5",
    z: 401,
  });
  k.group(sky, sea);
  // Island
  k.group(
    k.shape("ellipse", 1050, 560, 330, 140, "Insel: unser Ziel", {
      fill: C.lime,
      stroke: "#9cc95a",
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.text(1040, 230, 340, 60, "Wohin wollen wir?", {
      size: 22,
      bold: true,
      align: "center",
    }),
  );
  k.note(1110, 300, "Unser Ziel …", C.lime, { w: 220, h: 140 });
  // Boat
  const hull = k.shape("box", 500, 610, 380, 80, "Wir", {
    fill: "#b5651d",
    stroke: "#8a4b14",
    ink: C.white,
    bold: true,
    align: "center",
    valign: "middle",
    size: 22,
  });
  const mast = k.line(690, 330, 690, 610, { color: "#8a4b14", width: 4 });
  const sail = k.shape("diamond", 560, 340, 260, 250, "", {
    fill: C.white,
    stroke: C.muted,
  });
  const anchorLine = k.line(560, 690, 560, 930, {
    color: C.ink,
    width: 2,
    dash: "dashed",
  });
  const anchor = k.shape("ellipse", 515, 930, 90, 70, "Anker", {
    fill: C.grey,
    stroke: C.ink,
    size: 14,
    align: "center",
    valign: "middle",
  });
  k.group(hull, mast, sail, anchorLine, anchor);
  // Wind
  k.group(
    k.text(40, 220, 420, 50, "Wind: Was treibt uns an?", {
      size: 22,
      bold: true,
    }),
    k.line(380, 420, 520, 430, { arrow: true, color: C.green, width: 3 }),
    k.line(380, 500, 540, 500, { arrow: true, color: C.green, width: 3 }),
  );
  k.note(40, 290, "Gute Zusammenarbeit", C.mint, { w: 160, h: 120, size: 16 });
  k.note(210, 290, "…", C.mint, { w: 160, h: 120, size: 16 });
  // Anchor area
  k.text(40, 700, 400, 50, "Anker: Was bremst uns?", { size: 22, bold: true });
  k.note(40, 770, "Zu viele Abstimmungen", C.peach, {
    w: 180,
    h: 120,
    size: 16,
  });
  k.note(240, 770, "…", C.peach, { w: 180, h: 120, size: 16 });
  // Rocks
  k.group(
    k.shape("diamond", 950, 830, 140, 110, "", {
      fill: "#8f9a95",
      stroke: "#6c7772",
    }),
    k.shape("diamond", 1060, 870, 110, 90, "", {
      fill: "#a7b1ac",
      stroke: "#6c7772",
    }),
    k.text(900, 960, 480, 50, "Klippen: Welche Risiken sehen wir?", {
      size: 20,
      bold: true,
      ink: C.ink,
    }),
  );
  k.note(1190, 760, "Risiko …", C.rose, { w: 180, h: 120, size: 16 });
  // Actions
  k.help(1450, 190, 550, [
    "Notizen an die passenden Stellen legen",
    "Ähnliches gruppieren und abstimmen",
    "Die wichtigsten Punkte in Maßnahmen übersetzen",
  ]);
  k.text(1450, 400, 550, 50, "Maßnahmen", { size: 26, bold: true });
  k.table(
    1450,
    460,
    [
      ["Was tun wir?", "Wer?", "Bis wann?"],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
    { widths: [290, 130, 130], row: 56 },
  );
}

function retro4l(k) {
  k.header(
    "Retrospektive: 4L",
    "Liked, Learned, Lacked, Longed for – vier Blickwinkel auf den letzten Zeitraum.",
    1800,
  );
  const quads = [
    ["Gefallen", "Was hat uns gefallen?", C.mint, 0, 190],
    ["Gelernt", "Was haben wir gelernt?", C.blue, 920, 190],
    ["Gefehlt", "Was hat uns gefehlt?", C.peach, 0, 640],
    ["Gewünscht", "Was wünschen wir uns?", C.lilac, 920, 640],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 880, 420, title, fill, {
      hint,
      size: 28,
      ...(x ? { align: "right" } : {}),
    });
    const nx = x ? x + 390 : x + 30;
    k.note(nx, y + 120, "…", C.white, { w: 220, h: 150 });
    k.note(nx + 240, y + 120, "…", C.white, { w: 220, h: 150 });
  }
  k.shape("ellipse", 720, 555, 360, 140, "Zeitraum:\n…", {
    fill: C.white,
    stroke: C.green,
    strokeWidth: 3,
    bold: true,
    align: "center",
    valign: "middle",
    z: 2900,
    lock: "position",
  });
  k.text(0, 1100, 900, 50, "Vereinbarungen", { size: 26, bold: true });
  k.table(
    0,
    1160,
    [
      ["Was ändern wir?", "Wer kümmert sich?", "Bis wann?", "Erledigt?"],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
    ],
    { widths: [900, 360, 300, 240], row: 52 },
  );
}

/* ------------------------------------------------------------------- Ideas */

function brainstorm(k) {
  k.header(
    "Ideenwerkstatt",
    "Von der Herausforderung über viele Ideen zur Bewertung und zu kleinen Experimenten.",
    2560,
  );
  const frames = [
    ["Herausforderung", 0, 520, 15, "Die Frage gemeinsam schärfen."],
    [
      "Ideen sammeln",
      560,
      700,
      20,
      "Erst sammeln, nicht bewerten. Menge vor Qualität.",
    ],
    ["Bewerten", 1300, 700, 15, "Ideen nach Nutzen und Aufwand einordnen."],
    ["Experimente", 2040, 520, 15, "Die besten Ideen klein ausprobieren."],
  ];
  frames.forEach(([title, x, w, minutes, description], i) =>
    k.frame(x, 190, w, 760, `${i + 1} ${title}`, {
      order: i,
      minutes,
      description,
    }),
  );
  // 1 challenge
  k.text(30, 250, 460, 40, "Wie könnten wir …", {
    size: 22,
    bold: true,
    ink: C.green,
  });
  k.note(30, 300, "… erreichen, dass …?", C.mint, {
    w: 460,
    h: 200,
    size: 24,
    bold: true,
    align: "center",
    valign: "middle",
  });
  k.note(30, 530, "Für wen lösen wir das?", C.yellow, {
    w: 220,
    h: 150,
    size: 16,
  });
  k.note(270, 530, "Woran erkennen wir Erfolg?", C.yellow, {
    w: 220,
    h: 150,
    size: 16,
  });
  k.text(
    30,
    710,
    460,
    200,
    "Tipp: Eine gute Frage ist offen, konkret und macht Lust auf Ideen.",
    {
      size: 15,
      italic: true,
      ink: C.muted,
    },
  );
  // 2 ideas
  const colors = [C.yellow, C.yellow, C.lilac, C.peach, C.yellow, C.blue];
  [
    "Eine mutige Idee …",
    "Eine einfache Idee …",
    "Was wäre, wenn …?",
    "Das Gegenteil …",
    "Von anderen lernen …",
    "…",
  ].forEach((text, i) =>
    k.note(
      590 + (i % 3) * 215,
      260 + Math.floor(i / 3) * 190,
      text,
      colors[i],
      {
        w: 200,
        h: 170,
        size: 17,
      },
    ),
  );
  k.zone(590, 660, 640, 260, "Ideen-Cluster", C.grey, {
    hint: "Ähnliche Ideen hier zusammenschieben und benennen.",
    dash: "dashed",
    stroke: "#c8c8c8",
  });
  // 3 matrix
  const mx = 1380,
    my = 260,
    mw = 580,
    mh = 600;
  const q = [
    ["Schnelle Erfolge", C.mintLight, 0, 0],
    ["Große Vorhaben", C.blueLight, 1, 0],
    ["Kleinigkeiten", C.sand, 0, 1],
    ["Lieber lassen", C.roseLight, 1, 1],
  ];
  for (const [label, fill, cx, cy] of q)
    k.shape(
      "box",
      mx + cx * (mw / 2),
      my + cy * (mh / 2),
      mw / 2,
      mh / 2,
      label,
      {
        fill,
        stroke: C.white,
        strokeWidth: 3,
        size: 16,
        bold: true,
        ink: C.muted,
        align: cx ? "right" : "left",
        valign: cy ? "bottom" : "top",
        z: 600,
      },
    );
  k.group(
    k.line(mx - 20, my + mh, mx - 20, my - 10, {
      arrow: true,
      width: 2.5,
      color: C.ink,
    }),
    k.text(mx - 80, my - 40, 200, 30, "Nutzen ↑", { size: 16, bold: true }),
    k.line(mx - 20, my + mh + 20, mx + mw + 10, my + mh + 20, {
      arrow: true,
      width: 2.5,
      color: C.ink,
    }),
    k.text(mx + mw - 160, my + mh + 30, 200, 30, "Aufwand →", {
      size: 16,
      bold: true,
      align: "right",
    }),
  );
  // 4 experiments
  k.table(
    2070,
    260,
    [
      ["Experiment", "Was lernen wir?", "Wer?"],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
    { widths: [180, 180, 100], row: 70 },
  );
  k.note(2070, 580, "Erster Schritt morgen: …", C.lime, {
    w: 460,
    h: 160,
    size: 20,
    bold: true,
  });
}

function designThinking(k) {
  k.header(
    "Design Thinking",
    "Fünf Phasen vom Verstehen bis zum Testen – und immer wieder zurück.",
    2300,
  );
  const phases = [
    [
      "Verstehen",
      C.mint,
      "Wer ist betroffen? Was wissen wir schon?",
      "Interviews, Beobachtung, Recherche",
    ],
    [
      "Sichtweise",
      C.blue,
      "Was brauchen die Menschen wirklich?",
      "Persona, Empathy Map, Kernfrage",
    ],
    [
      "Ideen finden",
      C.yellow,
      "Wie könnten wir das lösen?",
      "Brainwriting, Crazy 8, Analogien",
    ],
    [
      "Prototyp",
      C.peach,
      "Wie machen wir die Idee greifbar?",
      "Skizze, Papiermodell, Rollenspiel",
    ],
    [
      "Testen",
      C.lilac,
      "Was lernen wir aus Rückmeldungen?",
      "Feedback-Raster, Beobachtung",
    ],
  ];
  const bands = phases.map(([title, fill, question, methods], i) => {
    const x = i * 470;
    k.frame(x, 190, 430, 520, `${i + 1} ${title}`, {
      order: i,
      minutes: 20,
      description: question,
    });
    const band = k.shape("box", x + 20, 250, 390, 90, title, {
      fill,
      stroke: fill,
      size: 26,
      bold: true,
      align: "center",
      valign: "middle",
    });
    k.group(
      band,
      k.text(x + 20, 350, 390, 80, question, { size: 17, bold: true }),
      k.text(x + 20, 425, 390, 60, `Methoden: ${methods}`, {
        size: 14,
        italic: true,
        ink: C.muted,
      }),
    );
    k.note(x + 20, 520, "Erkenntnis …", fill, { w: 185, h: 160, size: 16 });
    k.note(x + 225, 520, "…", fill, { w: 185, h: 160, size: 16 });
    return band;
  });
  for (let i = 0; i < bands.length - 1; i++)
    k.arrow(bands[i], bands[i + 1], { color: C.green, width: 3 });
  k.text(
    0,
    740,
    2300,
    40,
    "Rückschleife: Nach dem Testen geht es oft zurück zu „Verstehen“ oder „Ideen finden“ – das ist gewollt.",
    {
      size: 17,
      italic: true,
      ink: C.muted,
      align: "center",
    },
  );
}

function empathyMap(k) {
  k.header(
    "Empathy Map",
    "Sich in eine Person hineinversetzen: Was sagt, denkt, tut und fühlt sie?",
    1600,
  );
  const quads = [
    ["Sagt", "Zitate, Aussagen", C.blue, 0, 190],
    ["Denkt", "Gedanken, Überzeugungen", C.lilac, 810, 190],
    ["Tut", "Verhalten, Handlungen", C.mint, 0, 710],
    ["Fühlt", "Gefühle, Sorgen, Freude", C.peach, 810, 710],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 790, 500, title, fill, {
      hint,
      size: 28,
      ...(x ? { align: "right" } : {}),
    });
    const nx = x < 800 ? x + 30 : x + 330;
    const ny = y < 700 ? y + 110 : y + 280;
    k.note(nx, ny, "…", C.white, { w: 200, h: 150 });
    k.note(nx + 220, ny, "…", C.white, { w: 200, h: 150 });
  }
  k.shape("ellipse", 550, 540, 500, 340, "", {
    fill: C.white,
    stroke: C.green,
    strokeWidth: 4,
    z: 2800,
  });
  k.note(650, 610, "Wer ist es?\nName, Rolle, Situation", C.yellow, {
    w: 300,
    h: 200,
    align: "center",
    valign: "middle",
    bold: true,
  });
  const pains = k.zone(0, 1240, 790, 300, "Schmerzpunkte", C.rose, {
    hint: "Was frustriert, hindert, ärgert?",
  });
  k.note(pains.x + 30, pains.y + 110, "…", C.white, { w: 200, h: 150 });
  const gains = k.zone(810, 1240, 790, 300, "Gewinne", C.lime, {
    hint: "Was wünscht sich die Person, was hilft ihr?",
  });
  k.note(gains.x + 30, gains.y + 110, "…", C.white, { w: 200, h: 150 });
}

/* ---------------------------------------------------------------- Strategy */

function swot(k) {
  k.header(
    "SWOT-Analyse",
    "Stärken und Schwächen (intern), Chancen und Risiken (extern) – und daraus Strategien ableiten.",
    1780,
  );
  k.group(
    k.shape("box", 160, 190, 800, 40, "hilfreich", {
      fill: C.green,
      stroke: C.green,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 980, 190, 800, 40, "hinderlich", {
      fill: C.red,
      stroke: C.red,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 250, 140, 400, "intern", {
      fill: C.deep,
      stroke: C.deep,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 670, 140, 400, "extern", {
      fill: C.muted,
      stroke: C.muted,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
  );
  const quads = [
    ["S – Stärken", "Was können wir besonders gut?", C.mint, 160, 250],
    ["W – Schwächen", "Wo haben wir Lücken?", C.peach, 980, 250],
    ["O – Chancen", "Welche Entwicklungen nutzen uns?", C.blue, 160, 670],
    ["T – Risiken", "Was könnte uns gefährden?", C.rose, 980, 670],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 800, 400, title, fill, { hint, size: 26 });
    k.note(x + 30, y + 120, "…", C.white, { w: 220, h: 150 });
    k.note(x + 270, y + 120, "…", C.white, { w: 220, h: 150 });
  }
  k.text(0, 1120, 1780, 50, "Strategien ableiten", { size: 26, bold: true });
  k.table(
    0,
    1180,
    [
      ["", "Stärken nutzen", "Schwächen abbauen"],
      [
        "Chancen",
        "Mit welchen Stärken nutzen wir Chancen?",
        "Welche Schwächen beheben wir, um Chancen zu nutzen?",
      ],
      [
        "Risiken",
        "Wie wehren wir Risiken mit Stärken ab?",
        "Wie vermeiden wir, dass Schwächen auf Risiken treffen?",
      ],
    ],
    {
      widths: [220, 780, 780],
      row: 80,
      colors: [
        ["", "", ""],
        [C.blueLight, "", ""],
        [C.roseLight, "", ""],
      ],
    },
  );
}

function eisenhower(k) {
  k.header(
    "Eisenhower-Matrix",
    "Aufgaben nach Wichtigkeit und Dringlichkeit sortieren – und entscheiden, was zuerst kommt.",
    1660,
  );
  k.group(
    k.shape("box", 200, 190, 720, 50, "dringend", {
      fill: C.deep,
      stroke: C.deep,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 940, 190, 720, 50, "nicht dringend", {
      fill: C.muted,
      stroke: C.muted,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 260, 180, 480, "wichtig", {
      fill: C.deep,
      stroke: C.deep,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 760, 180, 480, "nicht wichtig", {
      fill: C.muted,
      stroke: C.muted,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
  );
  const quads = [
    ["A · Sofort erledigen", "Selbst und zeitnah", C.rose, 200, 260],
    ["B · Einplanen", "Termin setzen, selbst erledigen", C.mint, 940, 260],
    ["C · Abgeben", "Wer kann das übernehmen?", C.yellow, 200, 760],
    ["D · Weglassen", "Bewusst nicht tun", C.grey, 940, 760],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 720, 480, title, fill, { hint, size: 26 });
    k.note(x + 30, y + 120, "Aufgabe …", C.white, { w: 200, h: 130, size: 16 });
  }
  k.help(
    0,
    1280,
    1660,
    [
      "Alle Aufgaben als Notizen sammeln",
      "In die passenden Felder ziehen",
      "A heute angehen, B in den Kalender, C übergeben, D streichen",
    ],
    { h: 160 },
  );
}

function stakeholder(k) {
  k.header(
    "Stakeholder-Analyse",
    "Wer ist beteiligt, wie stark ist Einfluss und Interesse – und wie binden wir sie ein?",
    1900,
  );
  const mx = 120,
    my = 200,
    s = 460;
  const q = [
    ["Zufriedenstellen", "großer Einfluss, wenig Interesse", C.blue, 0, 0],
    ["Eng einbinden", "großer Einfluss, großes Interesse", C.mint, 1, 0],
    ["Beobachten", "wenig Einfluss, wenig Interesse", C.grey, 0, 1],
    ["Informieren", "wenig Einfluss, großes Interesse", C.yellow, 1, 1],
  ];
  for (const [title, hint, fill, cx, cy] of q)
    k.zone(mx + cx * (s + 20), my + cy * (s + 20), s, s, title, fill, { hint });
  k.group(
    k.line(mx - 30, my + 2 * s + 20, mx - 30, my - 10, {
      arrow: true,
      width: 3,
      color: C.ink,
    }),
    k.text(-40, my + s - 20, 120, 40, "Einfluss", { size: 16, bold: true }),
    k.line(mx - 30, my + 2 * s + 50, mx + 2 * s + 30, my + 2 * s + 50, {
      arrow: true,
      width: 3,
      color: C.ink,
    }),
    k.text(mx + s - 60, my + 2 * s + 60, 160, 30, "Interesse", {
      size: 16,
      bold: true,
      align: "center",
    }),
  );
  k.note(mx + s + 40, my + 130, "z. B. Geschäftsführung", C.white, {
    w: 180,
    h: 110,
    size: 16,
  });
  k.note(mx + s + 40, my + s + 150, "z. B. Nutzende", C.white, {
    w: 180,
    h: 110,
    size: 16,
  });
  k.text(1140, 200, 760, 50, "Steckbriefe", { size: 26, bold: true });
  k.table(
    1140,
    260,
    [
      ["Wer?", "Erwartung", "Haltung", "Maßnahme"],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
    ],
    { widths: [180, 220, 120, 240], row: 64 },
  );
  k.help(1140, 700, 760, [
    "Beteiligte als Notizen in die Matrix legen",
    "Wichtige Personen im Steckbrief beschreiben",
    "Haltung: + unterstützt, o neutral, – kritisch",
  ]);
}

function okr(k) {
  k.header(
    "Ziele & Schlüsselergebnisse (OKR)",
    "Ein klares Ziel, drei messbare Ergebnisse und die Vorhaben, die dorthin führen.",
    1900,
  );
  k.group(
    k.text(160, 190, 400, 40, "Ziel – qualitativ, motivierend", {
      size: 16,
      bold: true,
      ink: C.muted,
    }),
    k.text(680, 190, 600, 40, "Schlüsselergebnisse – messbar, von X auf Y", {
      size: 16,
      bold: true,
      ink: C.muted,
    }),
    k.text(1380, 190, 520, 40, "Vorhaben – was wir dafür tun", {
      size: 16,
      bold: true,
      ink: C.muted,
    }),
  );
  [0, 1, 2].forEach((row) => {
    const y = 240 + row * 360;
    k.shape("box", 0, y, 1900, 330, "", {
      fill: row % 2 ? C.white : C.mintLight,
      stroke: C.mintLight,
      z: 300,
    });
    k.shape("ellipse", 30, y + 125, 90, 80, `Ziel ${row + 1}`, {
      fill: C.green,
      stroke: C.green,
      ink: C.white,
      bold: true,
      size: 15,
      align: "center",
      valign: "middle",
    });
    const goal = k.note(160, y + 30, `Ziel ${row + 1}: …`, C.mint, {
      w: 420,
      h: 270,
      size: 22,
      bold: true,
      valign: "middle",
    });
    [0, 1, 2].forEach((r) => {
      const kr = k.note(
        680,
        y + 20 + r * 100,
        `KR ${row + 1}.${r + 1}: von … auf …`,
        C.yellow,
        {
          w: 600,
          h: 88,
          size: 17,
          valign: "middle",
        },
      );
      k.arrow(goal, kr, {
        from: "right",
        to: "left",
        color: C.green,
        width: 2,
      });
    });
    k.note(1380, y + 30, "Vorhaben …", C.lilac, { w: 240, h: 130, size: 16 });
    k.note(1640, y + 30, "…", C.lilac, { w: 240, h: 130, size: 16 });
  });
}

/* ---------------------------------------------------------------- Projects */

function projectStart(k, dates) {
  k.header(
    "Projektstart",
    "Projektsteckbrief, Team, Risiken und grobe Meilensteine auf einen Blick.",
    2160,
  );
  const cells = [
    ["Ziel", "Was wollen wir erreichen?", C.mint],
    ["Nutzen", "Wem hilft das Ergebnis?", C.lime],
    ["Zielgruppe", "Für wen machen wir das?", C.blue],
    ["Gehört dazu", "Umfang des Projekts", C.yellow],
    ["Gehört nicht dazu", "Bewusste Grenzen", C.peach],
    ["Erfolg heißt …", "Woran messen wir das?", C.lilac],
  ];
  cells.forEach(([title, hint, fill], i) => {
    const x = (i % 3) * 360,
      y = 190 + Math.floor(i / 3) * 290;
    k.zone(x, y, 340, 270, title, fill, { hint });
    k.note(x + 20, y + 100, "…", C.white, { w: 300, h: 150 });
  });
  k.text(1120, 190, 1040, 40, "Team & Rollen", { size: 24, bold: true });
  k.table(
    1120,
    240,
    [
      ["Rolle", "Name", "Aufgabe"],
      ["Projektleitung", "", ""],
      ["Auftraggeber*in", "", ""],
      ["Team", "", ""],
      ["Beratung", "", ""],
    ],
    { widths: [260, 300, 480] },
  );
  k.text(1120, 490, 1040, 40, "Risiken", { size: 24, bold: true });
  k.table(
    1120,
    540,
    [
      ["Risiko", "Wahrscheinlich", "Auswirkung", "Gegenmaßnahme"],
      ["", "hoch", "mittel", ""],
      ["", "mittel", "hoch", ""],
      ["", "", "", ""],
    ],
    {
      widths: [340, 180, 180, 340],
      colors: [
        ["", "", "", ""],
        ["", C.roseLight, C.peachLight, ""],
        ["", C.peachLight, C.roseLight, ""],
        ["", "", "", ""],
      ],
    },
  );
  k.timeline(
    0,
    800,
    { start: dates.month, unit: "month", count: 6 },
    [
      [0, 1, "Auftakt & Planung", C.mint],
      [1, 2, "Umsetzung Teil 1", C.yellow],
      [3, 2, "Umsetzung Teil 2", C.yellow],
      [5, 1, "Abschluss & Übergabe", C.lilac],
      [2, 1, "Zwischenstand", C.peach],
    ],
    { title: "Meilensteine", slot: 360 },
  );
}

function projectTimeline(k, dates) {
  k.header(
    "Projektzeitplan",
    "Phasen als Balken über mehrere Wochen ziehen. Breite = Dauer; alles ordnet sich automatisch ein.",
    2160,
  );
  const frame = k.timeline(
    0,
    190,
    { start: dates.week, unit: "week", count: 12 },
    [
      [0, 2, "Analyse", C.blue],
      [2, 2, "Konzept", C.lilac],
      [4, 4, "Umsetzung", C.yellow],
      [8, 2, "Test", C.peach],
      [10, 2, "Einführung", C.mint],
      [0, 12, "Kommunikation & Abstimmung mit Beteiligten", C.grey],
      [3, 1, "Freigabe", C.rose],
      [9, 1, "Abnahme", C.rose],
    ],
    { title: "Zeitplan", slot: 180 },
  );
  const y = frame.y + frame.height + 60;
  const legend = k.zone(0, y, 700, 330, "Legende", C.sand, {});
  [
    ["Analyse & Konzept", C.blue],
    ["Umsetzung", C.yellow],
    ["Test & Einführung", C.peach],
    ["Meilenstein / Freigabe", C.rose],
    ["Laufende Aufgaben", C.grey],
  ].forEach(([label, fill], i) =>
    k.group(
      k.shape("box", legend.x + 20, legend.y + 70 + i * 48, 60, 36, "", {
        fill,
        stroke: fill,
      }),
      k.text(legend.x + 100, legend.y + 72 + i * 48, 560, 36, label, {
        size: 17,
        valign: "middle",
      }),
    ),
  );
  k.text(760, y, 1400, 40, "Meilensteine", { size: 24, bold: true });
  k.table(
    760,
    y + 50,
    [
      ["Meilenstein", "Datum", "Verantwortlich", "Status"],
      ["Konzept freigegeben", "", "", "offen"],
      ["Umsetzung abgeschlossen", "", "", "offen"],
      ["Abnahme", "", "", "offen"],
      ["Einführung", "", "", "offen"],
    ],
    {
      widths: [560, 240, 360, 240],
      colors: [
        ["", "", "", ""],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
      ],
    },
  );
}

function decision(k) {
  k.header(
    "Entscheidungsvorlage",
    "Frage klären, Optionen vergleichen, gewichtet bewerten und nachvollziehbar entscheiden.",
    2000,
  );
  const steps = [
    "Frage klären",
    "Optionen sammeln",
    "Bewerten",
    "Entscheiden",
  ].map((label, i) =>
    k.shape("box", i * 520, 190, 440, 70, `${i + 1}  ${label}`, {
      fill: i === 3 ? C.green : C.mint,
      stroke: i === 3 ? C.green : C.mint,
      ink: i === 3 ? C.white : C.ink,
      bold: true,
      size: 20,
      align: "center",
      valign: "middle",
    }),
  );
  for (let i = 0; i < 3; i++)
    k.arrow(steps[i], steps[i + 1], { color: C.green, width: 3 });
  const q = k.zone(0, 300, 620, 320, "Die Frage", C.blueLight, {
    hint: "Was genau entscheiden wir – und bis wann?",
  });
  k.note(q.x + 20, q.y + 100, "Sollen wir …?", C.white, {
    w: 580,
    h: 190,
    size: 22,
    bold: true,
  });
  const o = k.zone(660, 300, 1340, 320, "Optionen", C.yellow, {
    hint: "Kurz beschreiben: Was heißt diese Option konkret?",
  });
  ["Option A: …", "Option B: …", "Option C: …"].forEach((text, i) =>
    k.note(o.x + 20 + i * 440, o.y + 100, text, C.white, { w: 420, h: 190 }),
  );
  k.text(0, 650, 1200, 40, "Bewertung (Punkte 1–5, Gewicht in %)", {
    size: 22,
    bold: true,
  });
  k.table(
    0,
    700,
    [
      ["Kriterium", "Gewicht", "Option A", "Option B", "Option C"],
      ["Kosten", "25 %", "", "", ""],
      ["Aufwand", "20 %", "", "", ""],
      ["Wirkung", "30 %", "", "", ""],
      ["Risiko", "15 %", "", "", ""],
      ["Akzeptanz", "10 %", "", "", ""],
      ["Ergebnis", "100 %", "", "", ""],
    ],
    {
      widths: [560, 240, 400, 400, 400],
      colors: [
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        [C.mint, C.mint, C.mint, C.mint, C.mint],
      ],
    },
  );
  const d = k.zone(0, 1040, 980, 280, "Entscheidung", C.mint, {});
  k.note(d.x + 20, d.y + 70, "Wir entscheiden uns für …", C.white, {
    w: 940,
    h: 180,
    size: 22,
    bold: true,
  });
  const n = k.zone(
    1020,
    1040,
    980,
    280,
    "Begründung & nächste Schritte",
    C.lilacLight,
    {},
  );
  k.note(n.x + 20, n.y + 70, "Weil …", C.white, { w: 460, h: 180 });
  k.note(n.x + 500, n.y + 70, "Als Nächstes …", C.white, { w: 460, h: 180 });
}

/* --------------------------------------------------------------- Education */

function lesson(k) {
  k.header(
    "Unterrichtsplanung",
    "Eine Stunde oder Einheit planen: Ziele, Ablauf, Differenzierung und Reflexion.",
    2000,
  );
  k.table(
    0,
    190,
    [
      ["Fach", "Klasse / Gruppe", "Thema", "Datum", "Dauer"],
      ["", "", "", "", "45 Minuten"],
    ],
    { widths: [400, 400, 400, 400, 400] },
  );
  const zones = [
    ["Lernziele", "Die Lernenden können …", C.mint],
    ["Vorwissen", "Was bringen sie mit?", C.blue],
    ["Material & Medien", "Was wird gebraucht?", C.peach],
  ];
  zones.forEach(([title, hint, fill], i) => {
    const z = k.zone(i * 680, 320, 640, 320, title, fill, { hint });
    k.note(z.x + 20, z.y + 100, "…", C.white, { w: 290, h: 180 });
    k.note(z.x + 330, z.y + 100, "…", C.white, { w: 290, h: 180 });
  });
  k.text(0, 680, 2000, 40, "Verlauf", { size: 24, bold: true });
  k.table(
    0,
    730,
    [
      [
        "Phase",
        "Zeit",
        "Inhalt / Lehrkraft",
        "Lernende",
        "Sozialform",
        "Material",
      ],
      ["Einstieg", "5'", "", "", "Plenum", ""],
      ["Erarbeitung", "20'", "", "", "Partnerarbeit", ""],
      ["Sicherung", "10'", "", "", "Plenum", ""],
      ["Übung / Transfer", "5'", "", "", "Einzelarbeit", ""],
      ["Abschluss", "5'", "", "", "Plenum", ""],
    ],
    {
      widths: [220, 100, 560, 560, 240, 320],
      row: 60,
      colors: [
        ["", "", "", "", "", ""],
        [C.mintLight, "", "", "", "", ""],
        [C.blueLight, "", "", "", "", ""],
        [C.lilacLight, "", "", "", "", ""],
        [C.peachLight, "", "", "", "", ""],
        [C.sand, "", "", "", "", ""],
      ],
    },
  );
  const diff = k.zone(0, 1140, 980, 300, "Differenzierung", C.lilac, {
    hint: "Hilfen, Zusatzaufgaben, unterschiedliche Zugänge",
  });
  k.note(diff.x + 20, diff.y + 100, "Für Schnelle: …", C.white, {
    w: 300,
    h: 170,
  });
  k.note(diff.x + 340, diff.y + 100, "Mit Hilfe: …", C.white, {
    w: 300,
    h: 170,
  });
  const ref = k.zone(1020, 1140, 980, 300, "Nach der Stunde", C.sand, {
    hint: "Was hat funktioniert, was ändere ich?",
  });
  k.note(ref.x + 20, ref.y + 100, "…", C.yellow, { w: 300, h: 170 });
}

function experiment(k) {
  k.header(
    "Experiment-Protokoll",
    "Forschen wie in der Wissenschaft: Frage, Vermutung, Versuch, Beobachtung und Auswertung.",
    2000,
  );
  const top = [
    ["Forschungsfrage", "Was wollen wir herausfinden?", C.blue],
    ["Vermutung", "Was glauben wir – und warum?", C.lilac],
    ["Material & Aufbau", "Was brauchen wir? Skizze!", C.peach],
  ];
  const bottom = [
    [
      "Auswertung & Ergebnis",
      "Stimmt die Vermutung? Was folgt daraus?",
      C.mint,
    ],
    ["Beobachtung", "Was sehen, messen, hören wir?", C.yellow],
    ["Durchführung", "Schritt für Schritt – was tun wir?", C.sky],
  ];
  const zones = [];
  top.forEach(([title, hint, fill], i) => {
    const z = k.zone(i * 700, 190, 600, 340, `${i + 1} ${title}`, fill, {
      hint,
    });
    k.note(z.x + 20, z.y + 110, "…", C.white, { w: 560, h: 200 });
    zones.push(z);
  });
  const row2 = bottom.map(([title, hint, fill], i) => {
    const z = k.zone(i * 700, 620, 600, 340, `${6 - i} ${title}`, fill, {
      hint,
    });
    k.note(z.x + 20, z.y + 110, "…", C.white, { w: 560, h: 200 });
    return z;
  });
  zones.push(...row2.reverse());
  for (let i = 0; i < zones.length - 1; i++)
    k.arrow(zones[i], zones[i + 1], { color: C.green, width: 3 });
  k.text(0, 1000, 1300, 40, "Messwerte", { size: 24, bold: true });
  k.table(
    0,
    1050,
    [
      ["Versuch", "Größe 1 (Einheit)", "Größe 2 (Einheit)", "Bemerkung"],
      ["1", "", "", ""],
      ["2", "", "", ""],
      ["3", "", "", ""],
      ["4", "", "", ""],
      ["Mittelwert", "", "", ""],
    ],
    { widths: [200, 320, 320, 460] },
  );
  k.shape(
    "box",
    1360,
    1000,
    640,
    300,
    "Sicherheit\n• Schutzbrille und Kittel?\n• Was darf nicht passieren?\n• Wer hilft im Notfall?",
    {
      fill: C.roseLight,
      stroke: C.red,
      strokeWidth: 2,
      dash: "dashed",
      size: 18,
    },
  );
}

function reflection(k) {
  k.header(
    "Lernreflexion",
    "Wo stehe ich? Selbsteinschätzung auf der Zielscheibe und 3-2-1-Rückblick.",
    1800,
  );
  const cx = 470,
    cy = 720;
  const rings = [
    [430, C.mintLight, "Fange ich gerade an"],
    [320, C.mint, "Klappt mit Hilfe"],
    [210, C.lime, "Kann ich gut"],
    [100, C.green, "Sicher!"],
  ];
  const parts = rings.map(([r, fill]) =>
    k.shape("ellipse", cx - r, cy - r, 2 * r, 2 * r, "", {
      fill,
      stroke: C.white,
      strokeWidth: 3,
    }),
  );
  parts.push(
    k.line(cx - 430, cy, cx + 430, cy, { color: C.white, width: 3 }),
    k.line(cx, cy - 430, cx, cy + 430, { color: C.white, width: 3 }),
  );
  rings.forEach(([r, , label], i) =>
    parts.push(
      k.text(cx + 8, cy - r + 6, 200, 26, label, {
        size: 13,
        bold: true,
        ink: i === 3 ? C.white : C.ink,
      }),
    ),
  );
  k.group(...parts);
  [
    ["Ich verstehe das Thema", 20, 230],
    ["Ich kann es erklären", 700, 230],
    ["Ich kann es anwenden", 20, 1170],
    ["Ich finde Fehler", 700, 1170],
  ].forEach(([label, x, y]) =>
    k.text(x, y, 300, 40, label, { size: 18, bold: true }),
  );
  k.text(
    20,
    1220,
    900,
    40,
    "Setze je Aussage eine kleine Notiz so nah an die Mitte, wie es für dich passt.",
    {
      size: 15,
      italic: true,
      ink: C.muted,
    },
  );
  const three = k.zone(
    1000,
    190,
    800,
    380,
    "3 Dinge, die ich gelernt habe",
    C.mint,
    {},
  );
  [0, 1, 2].forEach((i) =>
    k.note(three.x + 20 + i * 255, three.y + 80, `${i + 1}. …`, C.white, {
      w: 240,
      h: 170,
    }),
  );
  const two = k.zone(
    1000,
    600,
    800,
    320,
    "2 Dinge, die ich spannend fand",
    C.yellow,
    {},
  );
  [0, 1].forEach((i) =>
    k.note(two.x + 20 + i * 385, two.y + 80, "…", C.white, { w: 370, h: 170 }),
  );
  const one = k.zone(
    1000,
    950,
    800,
    300,
    "1 Frage, die ich noch habe",
    C.lilac,
    {},
  );
  k.note(one.x + 20, one.y + 80, "?", C.white, { w: 760, h: 170 });
  const next = k.zone(
    0,
    1290,
    1800,
    200,
    "Mein nächster Schritt",
    C.peachLight,
    {},
  );
  k.note(next.x + 20, next.y + 70, "Als Nächstes übe ich …", C.peach, {
    w: 1760,
    h: 110,
    size: 20,
  });
}

/* -------------------------------------------------------------------- Team */

function meeting(k) {
  k.header(
    "Besprechung & Protokoll",
    "Tagesordnung, Notizen, Entscheidungen und Aufgaben an einem Ort – direkt im Termin mitschreiben.",
    1800,
  );
  k.table(
    0,
    190,
    [
      ["Datum", "Ort / Link", "Moderation", "Protokoll", "Teilnehmende"],
      ["", "", "", "", ""],
    ],
    { widths: [240, 360, 260, 260, 680] },
  );
  k.text(0, 310, 880, 40, "Tagesordnung", { size: 24, bold: true });
  k.table(
    0,
    360,
    [
      ["Nr.", "Thema", "Ziel", "Zeit", "Wer"],
      ["1", "Begrüßung & Rückblick", "Info", "5'", ""],
      ["2", "", "Entscheidung", "", ""],
      ["3", "", "Austausch", "", ""],
      ["4", "Verschiedenes", "Info", "5'", ""],
    ],
    { widths: [70, 380, 190, 100, 140], row: 52 },
  );
  const notes = k.zone(0, 660, 880, 420, "Notizen", C.yellow, {
    hint: "Wichtige Punkte aus der Diskussion",
  });
  k.note(notes.x + 20, notes.y + 100, "…", C.white, { w: 260, h: 150 });
  k.note(notes.x + 300, notes.y + 100, "…", C.white, { w: 260, h: 150 });
  const dec = k.zone(920, 310, 880, 330, "Entscheidungen", C.mint, {
    hint: "Was wurde beschlossen?",
  });
  k.note(dec.x + 20, dec.y + 100, "Beschluss 1: …", C.white, {
    w: 410,
    h: 190,
  });
  k.note(dec.x + 450, dec.y + 100, "Beschluss 2: …", C.white, {
    w: 410,
    h: 190,
  });
  k.text(920, 660, 880, 40, "Aufgaben", { size: 24, bold: true });
  k.table(
    920,
    710,
    [
      ["Aufgabe", "Wer?", "Bis wann?", "Status"],
      ["", "", "", "offen"],
      ["", "", "", "offen"],
      ["", "", "", "offen"],
      ["", "", "", "offen"],
    ],
    {
      widths: [420, 160, 160, 140],
      row: 52,
      colors: [
        ["", "", "", ""],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
      ],
    },
  );
  k.note(920, 990, "Nächster Termin: …", C.sky, {
    w: 880,
    h: 90,
    size: 20,
    bold: true,
    valign: "middle",
  });
}

function teamCanvas(k) {
  k.header(
    "Team-Canvas",
    "Gemeinsam klären, wer wir sind, wofür wir stehen und wie wir zusammenarbeiten.",
    1800,
  );
  const left = [
    ["Menschen & Rollen", "Wer ist dabei, wer macht was?", C.blue],
    ["Gemeinsame Ziele", "Was wollen wir zusammen erreichen?", C.mint],
    ["Persönliche Ziele", "Was will jede*r für sich mitnehmen?", C.lime],
  ];
  const right = [
    ["Werte", "Was ist uns wichtig?", C.lilac],
    ["Bedürfnisse", "Was brauchen wir voneinander?", C.peach],
    ["Regeln & Abläufe", "Wie arbeiten und entscheiden wir?", C.yellow],
  ];
  left.forEach(([title, hint, fill], i) => {
    const z = k.zone(0, 190 + i * 300, 560, 280, title, fill, { hint });
    k.note(z.x + 20, z.y + 100, "…", C.white, { w: 250, h: 150, size: 16 });
  });
  right.forEach(([title, hint, fill], i) => {
    const z = k.zone(1240, 190 + i * 300, 560, 280, title, fill, { hint });
    k.note(z.x + 20, z.y + 100, "…", C.white, { w: 250, h: 150, size: 16 });
  });
  k.zone(600, 190, 600, 880, "Unser Zweck", C.mintLight, {
    hint: "Warum gibt es uns als Team?",
    size: 26,
  });
  k.shape("ellipse", 640, 420, 520, 420, "", {
    fill: C.white,
    stroke: C.green,
    strokeWidth: 3,
    dash: "dashed",
  });
  k.note(720, 530, "Wir sind da, um …", C.mint, {
    w: 360,
    h: 200,
    size: 22,
    bold: true,
    align: "center",
    valign: "middle",
  });
  const strengths = k.zone(
    0,
    1110,
    880,
    260,
    "Stärken & Fähigkeiten",
    C.mint,
    {},
  );
  k.note(strengths.x + 20, strengths.y + 70, "…", C.white, {
    w: 250,
    h: 160,
    size: 16,
  });
  const weak = k.zone(920, 1110, 880, 260, "Schwächen & Risiken", C.rose, {});
  k.note(weak.x + 20, weak.y + 70, "…", C.white, { w: 250, h: 160, size: 16 });
}

function eventPlanning(k, dates) {
  k.header(
    "Veranstaltungsplanung",
    "Eckdaten, Zeitplan, Aufgaben und Budget für eine Veranstaltung an einem Ort.",
    2240,
  );
  k.text(0, 190, 1000, 40, "Eckdaten", { size: 24, bold: true });
  k.table(
    0,
    240,
    [
      ["Was", "Details"],
      ["Anlass", ""],
      ["Datum & Uhrzeit", ""],
      ["Ort", ""],
      ["Zielgruppe", ""],
      ["Teilnehmende (erwartet)", ""],
      ["Verantwortlich", ""],
    ],
    { widths: [320, 700] },
  );
  k.text(1080, 190, 1160, 40, "Budget", { size: 24, bold: true });
  k.table(
    1080,
    240,
    [
      ["Posten", "Geplant", "Tatsächlich", "Notiz"],
      ["Raum", "", "", ""],
      ["Verpflegung", "", "", ""],
      ["Technik", "", "", ""],
      ["Material & Druck", "", "", ""],
      ["Werbung", "", "", ""],
      ["Summe", "", "", ""],
    ],
    {
      widths: [380, 220, 220, 340],
      colors: [
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        [C.mint, C.mint, C.mint, C.mint],
      ],
    },
  );
  const timeline = k.timeline(
    0,
    620,
    { start: dates.month, unit: "month", count: 4 },
    [
      [0, 1, "Konzept & Rahmen", C.blue],
      [1, 2, "Einladung & Werbung", C.yellow],
      [1, 1, "Referierende anfragen", C.lilac],
      [3, 1, "Veranstaltung", C.mint],
      [2, 1, "Technik & Ablauf proben", C.peach],
    ],
    { title: "Zeitplan", slot: 560 },
  );
  k.kanban(
    0,
    timeline.y + timeline.height + 60,
    ["Offen", "In Arbeit", "Wartet auf Rückmeldung", "Erledigt"],
    [
      [
        ["Raum reservieren", C.yellow],
        ["Catering anfragen", C.yellow],
      ],
      [["Einladung schreiben", C.mint]],
      [["Zusage Referentin", C.peach]],
      [["Termin festgelegt", C.grey]],
    ],
    { title: "Aufgaben", col: 560 },
  );
}

const define = (id, title, description, category, build, dates) => {
  const k = kit(id.replace("builtin:", ""));
  build(k, dates);
  return { id, title, description, category, elements: k.elements };
};

/** Designed templates (without the hand-made kanban and mindmap ones). */
export function libraryTemplates(dates = startDates()) {
  return [
    define(
      "builtin:workshop",
      "Workshop-Ablauf",
      "Ziele, Ablauftabelle und fünf Rahmen für den moderierten Ablauf mit Zeiten.",
      "workshop",
      workshopAgenda,
      dates,
    ),
    define(
      "builtin:checkin",
      "Check-in & Erwartungen",
      "Stimmungsbarometer, Erwartungen und Befürchtungen sowie gemeinsame Spielregeln.",
      "workshop",
      checkin,
      dates,
    ),
    define(
      "builtin:retro",
      "Retrospektive: Segelboot",
      "Antrieb, Bremsen, Risiken und Ziel als Bild – mit Maßnahmentabelle.",
      "workshop",
      retroSailboat,
      dates,
    ),
    define(
      "builtin:retro-4l",
      "Retrospektive: 4L",
      "Gefallen, gelernt, gefehlt, gewünscht – und daraus Vereinbarungen.",
      "workshop",
      retro4l,
      dates,
    ),
    define(
      "builtin:presentation-topics",
      "Präsentation nach Themen",
      "Titelfolie, Agenda, drei Themen mit je einer Abschnitts- und drei Inhaltsfolien sowie Abschluss – mit Platzhaltern und Sprechnotizen.",
      "present",
      presentationTopics,
      dates,
    ),
    define(
      "builtin:presentation-topics-empty",
      "Präsentation nach Themen – nur Rahmen",
      "Dieselbe Gliederung in Zeilen, aber nur leere 16:9-Rahmen zum freien Gestalten.",
      "present",
      presentationTopicsEmpty,
      dates,
    ),
    define(
      "builtin:presentation-short",
      "Kurzvortrag",
      "Fünf Folien in einer Zeile: Titel, Ausgangslage, Idee, Nutzen, nächste Schritte – mit Platzhaltern.",
      "present",
      shortTalk,
      dates,
    ),
    define(
      "builtin:presentation-short-empty",
      "Kurzvortrag – nur Rahmen",
      "Fünf leere 16:9-Rahmen in einer Zeile für einen kurzen Vortrag.",
      "present",
      shortTalkEmpty,
      dates,
    ),
    define(
      "builtin:brainstorm",
      "Ideenwerkstatt",
      "Herausforderung schärfen, Ideen sammeln, nach Nutzen und Aufwand bewerten, Experimente planen.",
      "ideas",
      brainstorm,
      dates,
    ),
    define(
      "builtin:design-thinking",
      "Design Thinking",
      "Fünf Phasen mit Leitfragen, Methoden und Platz für Erkenntnisse.",
      "ideas",
      designThinking,
      dates,
    ),
    define(
      "builtin:empathy-map",
      "Empathy Map",
      "Sagt, denkt, tut, fühlt – mit Schmerzpunkten und Gewinnen einer Person.",
      "ideas",
      empathyMap,
      dates,
    ),
    define(
      "builtin:swot",
      "SWOT-Analyse",
      "Stärken, Schwächen, Chancen und Risiken mit Strategietabelle.",
      "strategy",
      swot,
      dates,
    ),
    define(
      "builtin:eisenhower",
      "Eisenhower-Matrix",
      "Aufgaben nach wichtig und dringend sortieren.",
      "strategy",
      eisenhower,
      dates,
    ),
    define(
      "builtin:stakeholder",
      "Stakeholder-Analyse",
      "Einfluss-Interesse-Matrix mit Steckbriefen und Maßnahmen.",
      "strategy",
      stakeholder,
      dates,
    ),
    define(
      "builtin:okr",
      "Ziele & Schlüsselergebnisse",
      "Drei Ziele mit je drei messbaren Ergebnissen und Vorhaben.",
      "strategy",
      okr,
      dates,
    ),
    define(
      "builtin:planning",
      "Projektstart",
      "Projektsteckbrief, Team, Risiken und Meilensteine über sechs Monate.",
      "projects",
      projectStart,
      dates,
    ),
    define(
      "builtin:timeline",
      "Projektzeitplan",
      "Zwölf Wochen mit Phasenbalken, Legende und Meilensteintabelle.",
      "projects",
      projectTimeline,
      dates,
    ),
    define(
      "builtin:decision",
      "Entscheidungsvorlage",
      "Frage, Optionen, gewichtete Bewertung und dokumentierte Entscheidung.",
      "projects",
      decision,
      dates,
    ),
    define(
      "builtin:lesson",
      "Unterrichtsplanung",
      "Lernziele, Verlaufsplan mit Phasen, Differenzierung und Reflexion.",
      "education",
      lesson,
      dates,
    ),
    define(
      "builtin:experiment",
      "Experiment-Protokoll",
      "Vom Forschen bis zur Auswertung – mit Messwerttabelle und Sicherheitshinweisen.",
      "education",
      experiment,
      dates,
    ),
    define(
      "builtin:reflection",
      "Lernreflexion",
      "Zielscheibe zur Selbsteinschätzung und 3-2-1-Rückblick.",
      "education",
      reflection,
      dates,
    ),
    define(
      "builtin:meeting",
      "Besprechung & Protokoll",
      "Tagesordnung, Notizen, Entscheidungen und Aufgaben mit Status.",
      "team",
      meeting,
      dates,
    ),
    define(
      "builtin:team-canvas",
      "Team-Canvas",
      "Zweck, Ziele, Rollen, Werte und Regeln eines Teams.",
      "team",
      teamCanvas,
      dates,
    ),
    define(
      "builtin:event",
      "Veranstaltungsplanung",
      "Eckdaten, Budget, Zeitplan und Aufgabenboard für eine Veranstaltung.",
      "team",
      eventPlanning,
      dates,
    ),
  ];
}
