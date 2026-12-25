import { uiText } from "../shared/i18n.mjs";
import { randomBytes } from "node:crypto";
import { parseCookie, stringifySetCookie } from "cookie";
import { z } from "zod";
import { secretBox } from "./settings.mjs";

const cookieName = "wibo_guest_profile",
  lifetime = 30 * 86400;
const nameInput = z
  .string()
  .trim()
  .max(60)
  .refine((value) => !/[\p{Cc}\p{Cf}]/u.test(value));
const profileSchema = z
  .object({
    id: z.string().regex(/^[a-f0-9]{64}$/),
    customName: nameInput,
    expires: z.number().int().positive(),
  })
  .strict();
const animals = () => [
  uiText("Fuchs"),
  uiText("Delfin"),
  "Panda",
  "Otter",
  uiText("Kolibri"),
  "Koala",
  uiText("Pinguin"),
  uiText("Igel"),
];
export function guestProfiles(secret, production) {
  const box = secretBox(secret, "guest-profile");
  function read(req) {
    if (req.guestProfile?.expires > Date.now()) return req.guestProfile;
    try {
      const value = parseCookie(req.headers.cookie || "")[cookieName];
      if (!value || value.length > 2048) return null;
      const profile = profileSchema.parse(JSON.parse(box.open(value)));
      return profile.expires > Date.now() ? profile : null;
    } catch {
      return null;
    }
  }
  function write(req, res, profile) {
    req.guestProfile = profile;
    res.append(
      "Set-Cookie",
      stringifySetCookie({
        name: cookieName,
        value: box.seal(JSON.stringify(profile)),
        httpOnly: true,
        sameSite: "strict",
        secure: production,
        path: "/",
        maxAge: lifetime,
      }),
    );
    return profile;
  }
  function ensure(req, res) {
    const current = read(req);
    if (current) return (req.guestProfile = current);
    return write(req, res, {
      id: randomBytes(32).toString("hex"),
      customName: "",
      expires: Date.now() + lifetime * 1000,
    });
  }
  function display(profile) {
    if (!profile) return uiText("Gast");
    return (
      profile.customName ||
      uiText("Gast {0} {1}", animals()[parseInt(profile.id.slice(0, 2), 16) % animals().length], profile.id.slice(2, 6))
    );
  }
  function publicProfile(profile) {
    return { name: display(profile), customName: profile.customName };
  }
  function update(req, res, input) {
    const { name } = z.object({ name: nameInput }).strict().parse(input);
    return write(req, res, {
      ...(read(req) || { id: randomBytes(32).toString("hex") }),
      customName: name,
      expires: Date.now() + lifetime * 1000,
    });
  }
  return { read, ensure, update, display, publicProfile };
}
