import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

# Paths are relative to this script, so it runs from any checkout location.
ASSETS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")
OUTPUT_DIR = os.path.join(ASSETS_DIR, "App_Store")
PLAYSTORE_DIR = os.path.join(ASSETS_DIR, "Play_Store")
IMAGES_DIR = os.path.join(ASSETS_DIR, "images")

os.makedirs(OUTPUT_DIR, exist_ok=True)

# Apple standard dimensions
SIZES = {
    "6.7": (1290, 2796),
    "6.5": (1242, 2688),
}

# Fonts
FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"
FONT_REGULAR = r"C:\Windows\Fonts\segoeui.ttf"
FONT_SEMIBOLD = r"C:\Windows\Fonts\seguisb.ttf"

def get_font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()

def draw_rounded_rectangle(draw, box, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)

def create_landing_mockup(inner_w, inner_h):
    """Creates a high-fidelity mockup of the landing / intro page."""
    img = Image.new("RGB", (inner_w, inner_h), "#FBF8F3")
    draw = ImageDraw.Draw(img)
    
    # Header status bar
    time_font = get_font(FONT_SEMIBOLD, int(inner_h * 0.022))
    draw.text((int(inner_w * 0.08), int(inner_h * 0.02)), "9:41", fill="#1C1B1F", font=time_font)
    
    # Battery / wifi icons placeholder
    draw.ellipse((int(inner_w * 0.88), int(inner_h * 0.022), int(inner_w * 0.92), int(inner_h * 0.038)), fill="#1C1B1F")
    
    # Logo
    logo_path = os.path.join(IMAGES_DIR, "Anulekh_Logo.png")
    if os.path.exists(logo_path):
        logo = Image.open(logo_path).convert("RGBA")
        logo_size = int(inner_w * 0.32)
        logo = logo.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
        logo_mask = Image.new("L", (logo_size, logo_size), 0)
        mask_draw = ImageDraw.Draw(logo_mask)
        mask_draw.rounded_rectangle((0, 0, logo_size, logo_size), radius=int(logo_size * 0.28), fill=255)
        
        logo_x = (inner_w - logo_size) // 2
        logo_y = int(inner_h * 0.12)
        img.paste(logo, (logo_x, logo_y), logo_mask)
    
    # Title
    title_font = get_font(FONT_BOLD, int(inner_h * 0.048))
    subtitle_font = get_font(FONT_REGULAR, int(inner_h * 0.022))
    tagline_font = get_font(FONT_SEMIBOLD, int(inner_h * 0.024))
    
    title_y = int(inner_h * 0.30)
    draw.text((inner_w // 2, title_y), "Anulekh", fill="#1A2B4C", font=title_font, anchor="mm")
    draw.text((inner_w // 2, title_y + int(inner_h * 0.04)), "Bridging Ability With Opportunity", fill="#208AEF", font=tagline_font, anchor="mm")
    
    desc_y = title_y + int(inner_h * 0.08)
    draw.text((inner_w // 2, desc_y), "India's Accessible Examination & Scribe Matchmaking Platform", fill="#5A6B82", font=subtitle_font, anchor="mm")
    
    # Card 1: Student
    c1_y = int(inner_h * 0.44)
    c_w = int(inner_w * 0.86)
    c_h = int(inner_h * 0.16)
    c_x = (inner_w - c_w) // 2
    
    draw.rounded_rectangle((c_x, c1_y, c_x + c_w, c1_y + c_h), radius=28, fill="#FFFFFF", outline="#E2E8F0", width=3)
    card_title_font = get_font(FONT_BOLD, int(inner_h * 0.026))
    card_sub_font = get_font(FONT_REGULAR, int(inner_h * 0.020))
    
    # Blue accent circle
    draw.ellipse((c_x + int(c_w * 0.06), c1_y + int(c_h * 0.25), c_x + int(c_w * 0.06) + int(c_h * 0.5), c1_y + int(c_h * 0.75)), fill="#EBF4FF")
    draw.text((c_x + int(c_w * 0.06) + int(c_h * 0.25), c1_y + int(c_h * 0.5)), "🎓", font=get_font(FONT_BOLD, int(inner_h * 0.03)), anchor="mm")
    
    text_left = c_x + int(c_w * 0.28)
    draw.text((text_left, c1_y + int(c_h * 0.32)), "I am a Student", fill="#1A2B4C", font=card_title_font)
    draw.text((text_left, c1_y + int(c_h * 0.60)), "Request trusted scribes for board & competitive exams", fill="#64748B", font=card_sub_font)
    
    # Card 2: Scribe
    c2_y = c1_y + c_h + int(inner_h * 0.025)
    draw.rounded_rectangle((c_x, c2_y, c_x + c_w, c2_y + c_h), radius=28, fill="#FFFFFF", outline="#E2E8F0", width=3)
    draw.ellipse((c_x + int(c_w * 0.06), c2_y + int(c_h * 0.25), c_x + int(c_w * 0.06) + int(c_h * 0.5), c2_y + int(c_h * 0.75)), fill="#ECFDF5")
    draw.text((c_x + int(c_w * 0.06) + int(c_h * 0.25), c2_y + int(c_h * 0.5)), "✍️", font=get_font(FONT_BOLD, int(inner_h * 0.03)), anchor="mm")
    
    draw.text((text_left, c2_y + int(c_h * 0.32)), "I am a Volunteer Scribe", fill="#1A2B4C", font=card_title_font)
    draw.text((text_left, c2_y + int(c_h * 0.60)), "Support candidates in need & earn volunteer credits", fill="#64748B", font=card_sub_font)
    
    # Voice Button at bottom
    btn_y = int(inner_h * 0.82)
    btn_h = int(inner_h * 0.075)
    draw.rounded_rectangle((c_x, btn_y, c_x + c_w, btn_y + btn_h), radius=35, fill="#208AEF")
    btn_font = get_font(FONT_BOLD, int(inner_h * 0.024))
    draw.text((inner_w // 2, btn_y + btn_h // 2), "🎙️  Tap for Voice Assistance", fill="#FFFFFF", font=btn_font, anchor="mm")
    
    return img

def render_screenshot(size_name, width, height, slide_data):
    """
    Renders an Apple App Store screenshot in the given size.
    slide_data: dict with tag, title, subtitle, bg_color, inner_source ('landing' or filepath)
    """
    canvas = Image.new("RGB", (width, height), slide_data["bg_color"])
    draw = ImageDraw.Draw(canvas)
    
    scale = width / 1290.0
    
    # 1. Top Category Tag Pill
    tag_font = get_font(FONT_BOLD, int(24 * scale))
    tag_text = slide_data["tag"]
    
    # Measure tag width approx
    tag_w = int(len(tag_text) * 16 * scale + 48 * scale)
    tag_h = int(48 * scale)
    tag_x = (width - tag_w) // 2
    tag_y = int(120 * scale)
    
    draw.rounded_rectangle((tag_x, tag_y, tag_x + tag_w, tag_y + tag_h), radius=int(tag_h // 2), fill=slide_data["pill_bg"])
    draw.text((width // 2, tag_y + tag_h // 2), tag_text, fill=slide_data["pill_color"], font=tag_font, anchor="mm")
    
    # 2. Main Headline (Multi-line)
    title_font = get_font(FONT_BOLD, int(64 * scale))
    lines = slide_data["title"].split("\n")
    title_y = int(200 * scale)
    for line in lines:
        draw.text((width // 2, title_y), line, fill="#0F172A", font=title_font, anchor="mm")
        title_y += int(80 * scale)
        
    # 3. Subtitle
    sub_font = get_font(FONT_REGULAR, int(30 * scale))
    sub_y = title_y + int(10 * scale)
    draw.text((width // 2, sub_y), slide_data["subtitle"], fill="#475569", font=sub_font, anchor="mm")
    
    # 4. Device Mockup Frame
    device_w = int(960 * scale)
    device_h = int(2050 * scale)
    device_x = (width - device_w) // 2
    device_y = int(520 * scale)
    corner_r = int(75 * scale)
    
    # Shadow
    shadow_box = (device_x - int(10*scale), device_y - int(5*scale), device_x + device_w + int(10*scale), device_y + device_h + int(25*scale))
    draw.rounded_rectangle(shadow_box, radius=corner_r + int(10*scale), fill=slide_data["shadow_color"])
    
    # Device Outer Chassis
    chassis_box = (device_x, device_y, device_x + device_w, device_y + device_h)
    draw.rounded_rectangle(chassis_box, radius=corner_r, fill="#1E293B", outline="#334155", width=int(5*scale))
    
    # Device Screen Inner Content
    screen_inset = int(18 * scale)
    screen_w = device_w - (screen_inset * 2)
    screen_h = device_h - (screen_inset * 2)
    screen_x = device_x + screen_inset
    screen_y = device_y + screen_inset
    screen_r = corner_r - int(12 * scale)
    
    # Load inner content
    if slide_data["inner_source"] == "landing":
        content_img = create_landing_mockup(screen_w, screen_h)
    else:
        src = Image.open(slide_data["inner_source"]).convert("RGB")
        content_img = src.resize((screen_w, screen_h), Image.Resampling.LANCZOS)
        
    # Mask content with rounded corners
    mask = Image.new("L", (screen_w, screen_h), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.rounded_rectangle((0, 0, screen_w, screen_h), radius=screen_r, fill=255)
    
    canvas.paste(content_img, (screen_x, screen_y), mask)
    
    # Dynamic Island
    island_w = int(240 * scale)
    island_h = int(58 * scale)
    island_x = (width - island_w) // 2
    island_y = screen_y + int(22 * scale)
    draw.rounded_rectangle((island_x, island_y, island_x + island_w, island_y + island_h), radius=island_h // 2, fill="#000000")
    
    # Dynamic Island Camera lens
    draw.ellipse((island_x + int(170 * scale), island_y + int(18 * scale), island_x + int(195 * scale), island_y + int(43 * scale)), fill="#0A0F1D")
    
    # Bottom Home Bar Indicator
    bar_w = int(320 * scale)
    bar_h = int(10 * scale)
    bar_x = (width - bar_w) // 2
    bar_y = device_y + device_h - int(32 * scale)
    draw.rounded_rectangle((bar_x, bar_y, bar_x + bar_w, bar_y + bar_h), radius=bar_h // 2, fill="#1E293B")
    
    return canvas

def generate_all():
    slides = [
        {
            "name": "01_landing_brand",
            "tag": "ACCESSIBLE EXAM SUPPORT",
            "title": "Empowering Students\n& Certified Scribes",
            "subtitle": "AI-assisted exam matchmaking built for true inclusion",
            "bg_color": "#FDFBF7",
            "pill_bg": "#FEF3C7",
            "pill_color": "#B45309",
            "shadow_color": "#E5E1D8",
            "inner_source": "landing"
        },
        {
            "name": "02_inclusive_induction",
            "tag": "INCLUSIVE ONBOARDING",
            "title": "Designed For Complete\nAccessibility & Trust",
            "subtitle": "Screen reader optimized, voice commands & biometric login",
            "bg_color": "#F8FAFC",
            "pill_bg": "#E0E7FF",
            "pill_color": "#4338CA",
            "shadow_color": "#E2E8F0",
            "inner_source": os.path.join(PLAYSTORE_DIR, "screenshot_1_onboarding.jpg")
        },
        {
            "name": "03_student_dashboard",
            "tag": "STUDENT PLATFORM",
            "title": "Find Verified Scribes\nIn Minutes",
            "subtitle": "Instant matching for CBSE, UPSC, state boards & university exams",
            "bg_color": "#F0FDF4",
            "pill_bg": "#DCFCE7",
            "pill_color": "#15803D",
            "shadow_color": "#DCFCE7",
            "inner_source": os.path.join(PLAYSTORE_DIR, "screenshot_2_student_dashboard.jpg")
        },
        {
            "name": "04_scribe_console",
            "tag": "VOLUNTEER COMMUNITY",
            "title": "Empower Your City\nAs A Certified Scribe",
            "subtitle": "Browse requests nearby, track commitments & earn honors",
            "bg_color": "#FDF4FF",
            "pill_bg": "#F5D0FE",
            "pill_color": "#A21CAF",
            "shadow_color": "#F3E8FF",
            "inner_source": os.path.join(PLAYSTORE_DIR, "screenshot_3_scribe_console.jpg")
        },
        {
            "name": "05_chat_and_coordination",
            "tag": "REAL-TIME COORDINATION",
            "title": "Secure Communication\n& Voice Coordination",
            "subtitle": "Voice notes, admit card sharing & real-time exam assistance",
            "bg_color": "#EFF6FF",
            "pill_bg": "#DBEAFE",
            "pill_color": "#1D4ED8",
            "shadow_color": "#DBEAFE",
            "inner_source": os.path.join(PLAYSTORE_DIR, "screenshot_4_chat_and_support.jpg")
        }
    ]
    
    for size_label, (w, h) in SIZES.items():
        print(f"\n--- Generating {size_label}\" Display Screenshots ({w}x{h}) ---")
        for i, slide in enumerate(slides, 1):
            out_name = f"screenshot_{i}_{slide['name']}_{size_label}.png"
            out_path = os.path.join(OUTPUT_DIR, out_name)
            
            print(f"Rendering [{i}/5]: {out_name}...")
            img = render_screenshot(size_label, w, h, slide)
            # Apple requires 24-bit RGB without alpha
            img.save(out_path, "PNG", optimize=True)
            print(f" -> Saved: {out_path} ({os.path.getsize(out_path) // 1024} KB)")

    print("\n[SUCCESS] All 10 Apple App Store screenshots created successfully in:", OUTPUT_DIR)

if __name__ == "__main__":
    generate_all()
