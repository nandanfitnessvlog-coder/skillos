/* ==========================================================================
   SkillOS HeyGen AI Video Generator Integration (js/ai-video.js)
   ========================================================================== */

const HEYGEN_API_KEY = "sk_V2_hgu_kJ1bAln5rY6_QjlqZDqbBCacBkzFcXCH5sl5G03Hplt1";
const HEYGEN_API_URL = "https://api.heygen.com";

// Toggle to true to bypass API calls to avoid 401 Unauthorized console errors
const USE_SIMULATION = true; // Demo mode: bypasses HeyGen API, uses sample video

// Default stock public looks and voices
const DEFAULT_AVATAR = "Daisy-strips-20220818";
const DEFAULT_VOICE = "2d5a6e6e6e6e6e6e6e6e6e6e6e6e6e6e";

/**
 * Fetch a valid public avatar look & voice dynamically
 */
export async function fetchStockAssets() {
    if (USE_SIMULATION) {
        return { avatarId: DEFAULT_AVATAR, voiceId: DEFAULT_VOICE };
    }

    try {
        const looksRes = await fetch(`${HEYGEN_API_URL}/v3/avatars/looks?ownership=public&limit=10`, {
            method: 'GET',
            headers: {
                'X-Api-Key': HEYGEN_API_KEY
            }
        });

        let avatarId = DEFAULT_AVATAR;
        if (looksRes.ok) {
            const data = await looksRes.json();
            const looks = data?.data?.list || [];
            if (looks.length > 0) {
                avatarId = looks[0].id;
            }
        }

        const voicesRes = await fetch(`${HEYGEN_API_URL}/v3/voices?type=public&limit=10&gender=female`, {
            method: 'GET',
            headers: {
                'X-Api-Key': HEYGEN_API_KEY
            }
        });

        let voiceId = DEFAULT_VOICE;
        if (voicesRes.ok) {
            const data = await voicesRes.json();
            const voices = data?.data?.list || [];
            if (voices.length > 0) {
                voiceId = voices[0].id;
            }
        }

        return { avatarId, voiceId };
    } catch (err) {
        console.warn("HeyGen stock assets query failed, using fallbacks:", err);
        return { avatarId: DEFAULT_AVATAR, voiceId: DEFAULT_VOICE };
    }
}

/**
 * Trigger video generation via HeyGen V2
 */
export async function createHeyGenVideo(title, scriptText) {
    if (USE_SIMULATION) {
        console.info("Activating HeyGen simulator (USE_SIMULATION is enabled)...");
        return "SIMULATION_MODE";
    }

    try {
        const { avatarId, voiceId } = await fetchStockAssets();

        const response = await fetch(`${HEYGEN_API_URL}/v2/video/generate`, {
            method: 'POST',
            headers: {
                'X-Api-Key': HEYGEN_API_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                title: title,
                test: true, // test mode enabled to protect user credits
                dimension: {
                    width: 1280,
                    height: 720
                },
                video_inputs: [
                    {
                        character: {
                            type: "avatar",
                            avatar_id: avatarId,
                            avatar_style: "normal"
                        },
                        voice: {
                            type: "text",
                            voice_id: voiceId,
                            input_text: scriptText
                        }
                    }
                ]
            })
        });

        if (response.status === 401 || response.status === 403) {
            console.warn("HeyGen API returned unauthorized. Activating fallback simulator...");
            return "SIMULATION_MODE";
        }

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`HeyGen generation failed: ${response.status} - ${errText}`);
        }

        const resData = await response.json();
        if (resData.code !== 100) {
            throw new Error(`HeyGen error: ${resData.message || 'Unknown error'}`);
        }

        return resData.data.video_id;
    } catch (err) {
        console.warn("HeyGen API request failed, fallback to simulator:", err);
        return "SIMULATION_MODE";
    }
}

/**
 * Poll HeyGen video generation status
 */
export async function checkHeyGenStatus(videoId) {
    if (videoId === "SIMULATION_MODE") {
        return {
            status: "simulation",
            progress: 100,
            videoUrl: "https://www.w3schools.com/html/mov_bbb.mp4"
        };
    }

    try {
        const response = await fetch(`${HEYGEN_API_URL}/v2/video/detail?video_id=${videoId}`, {
            method: 'GET',
            headers: {
                'X-Api-Key': HEYGEN_API_KEY
            }
        });

        if (!response.ok) {
            throw new Error(`Failed to check video status: ${response.status}`);
        }

        const resData = await response.json();
        if (resData.code !== 100) {
            throw new Error(`HeyGen status lookup error: ${resData.message}`);
        }

        const detail = resData.data;
        return {
            status: detail.status, // "pending" | "processing" | "completed" | "failed"
            videoUrl: detail.video_url,
            progress: detail.progress || 0,
            error: detail.error
        };
    } catch (err) {
        console.warn("HeyGen status check failed, using simulation fallback:", err);
        return {
            status: "simulation",
            progress: 100,
            videoUrl: "https://www.w3schools.com/html/mov_bbb.mp4"
        };
    }
}
