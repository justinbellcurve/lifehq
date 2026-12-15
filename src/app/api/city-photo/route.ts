import { requireUser, unauthorized } from "@/lib/server/auth";
import { findCityPhoto, unsplashConfigured } from "@/lib/server/unsplash";

/** GET /api/city-photo?city=Panama%20City&country=Panama → { photo: CityPhoto | null } (signed in only). */
export async function GET(request: Request) {
  if (!(await requireUser(request))) return unauthorized();
  if (!unsplashConfigured()) return Response.json({ error: "Photos aren't set up." }, { status: 503 });

  const params = new URL(request.url).searchParams;
  const city = params.get("city")?.trim() ?? "";
  const country = params.get("country")?.trim() ?? "";
  if (!city || city.length > 100 || country.length > 100) {
    return Response.json({ error: "Give a city name." }, { status: 400 });
  }

  try {
    const photo = await findCityPhoto(city, country);
    return Response.json({ photo }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't reach Unsplash." }, { status: 502 });
  }
}
