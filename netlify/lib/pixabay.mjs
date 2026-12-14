// Pixabay 무료 사진 (공식 API, 환경변수 PIXABAY_API_KEY)
//  · 검색 결과 이미지 주소는 임시 주소라서, 고른 사진은 서버가 내려받아 앱 저장소에 보관한다 (API 안내 사항)
//  · 1분에 100회 제한 → 같은 검색은 메모리에 잠시 저장해 다시 쓴다
const key = () => String(process.env.PIXABAY_API_KEY || "").trim().replace(/^["']+|["']+$/g, "");
export const pixabayStatus = () => !!key();
const cache = new Map();

export async function pixabaySearch(q, { perPage = 20, orientation = "horizontal", minWidth = 1000, page = 1 } = {}) {
  if (!key()) throw new Error("Pixabay API 키(PIXABAY_API_KEY)가 설정되지 않았습니다");
  const query = String(q || "").trim().slice(0, 100);
  if (!query) return [];
  const params = new URLSearchParams({ key: key(), q: query, image_type: "photo", safesearch: "true", per_page: String(Math.max(3, Math.min(50, perPage))), page: String(page), min_width: String(minWidth), order: "popular" });
  if (orientation && orientation !== "all") params.set("orientation", orientation);
  if (/[가-힣]/.test(query)) params.set("lang", "ko");
  const ck = params.toString();
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.rows;
  const res = await fetch(`https://pixabay.com/api/?${ck}`);
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    if (res.status === 400 && /key/i.test(t)) throw new Error("Pixabay API 키가 올바르지 않습니다. PIXABAY_API_KEY 값을 확인해 주세요");
    if (res.status === 429) throw new Error("Pixabay 요청이 너무 많습니다 (1분 100회). 잠시 후 다시 시도해 주세요");
    throw new Error(`Pixabay 오류 (${res.status}): ${t.slice(0, 120)}`);
  }
  const j = await res.json();
  const rows = (j.hits || []).map((h) => ({ id: h.id, preview: h.previewURL, web: h.webformatURL, w: h.imageWidth, h: h.imageHeight, user: h.user, page: h.pageURL, tags: h.tags }));
  cache.set(ck, { at: Date.now(), rows });
  return rows;
}

// 사진 1장을 id로 다시 조회해 큰 이미지를 내려받는다 (클라이언트가 보낸 주소는 믿지 않는다)
export async function pixabayDownload(id) {
  if (!key()) throw new Error("Pixabay API 키(PIXABAY_API_KEY)가 설정되지 않았습니다");
  const res = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(key())}&id=${encodeURIComponent(String(id).replace(/\D/g, ""))}`);
  if (!res.ok) throw new Error(`Pixabay 사진 정보를 가져오지 못했습니다 (${res.status})`);
  const h = (await res.json()).hits?.[0];
  if (!h) throw new Error("Pixabay에서 사진을 찾을 수 없습니다");
  const url = h.largeImageURL || h.webformatURL;
  const img = await fetch(url);
  if (!img.ok) throw new Error(`Pixabay 사진을 내려받지 못했습니다 (${img.status})`);
  const buf = Buffer.from(await img.arrayBuffer());
  if (buf.length > 4.5 * 1024 * 1024) throw new Error("사진 파일이 너무 큽니다 (4.5MB 초과)");
  const mediaType = (img.headers.get("content-type") || "image/jpeg").split(";")[0];
  return { data: buf.toString("base64"), mediaType: mediaType.startsWith("image/") ? mediaType : "image/jpeg", credit: { source: "Pixabay", user: h.user, page: h.pageURL, id: h.id } };
}
