"""Shop signs and map clean-up, run after every prep.py:  python3 debrand.py work/scene.json

Every shop, café and bar keeps the name OpenStreetMap gives it (in the map's own script, as the signs on the street
read). Dropped: units the map marks vacant, ATMs (their bank is already signed), and points that are not shopfronts
(the statue, viewpoints, walking-route boards, ticket gates). The generic words below are only used for a place the map leaves unnamed.
"""
import json
import re
import sys

NOT_SHOPS = {'vacant', 'atm', 'artwork', 'memorial', 'statue', 'bench', 'vending_machine', 'viewpoint', 'information', 'ticket_validator'}

# words in the map's own name that say what the place serves, checked before the shop kind
BY_NAME = [
    (r'寿司|すし|スシ|鮨', '寿司', 'Sushi'),
    (r'ラーメン|らーめん|麺', 'ラーメン', 'Ramen'),
    (r'うどん', 'うどん', 'Udon'),
    (r'うなぎ', 'うなぎ', 'Eel'),
    (r'お好み焼|もんじゃ', 'お好み焼き', 'Okonomiyaki'),
    (r'とり|鳥|焼鳥', '焼鳥', 'Yakitori'),
    (r'駄菓子', '駄菓子', 'Sweets'),
]

BY_KIND = {
    'restaurant': ('食堂', 'Restaurant'), 'fast_food': ('軽食', 'Fast food'), 'cafe': ('カフェ', 'Café'),
    'pub': ('居酒屋', 'Izakaya'), 'bar': ('BAR', 'Bar'), 'nightclub': ('CLUB', 'Club'),
    'karaoke_box': ('カラオケ', 'Karaoke'), 'chemist': ('薬局', 'Pharmacy'), 'pharmacy': ('薬局', 'Pharmacy'),
    'clothes': ('洋服', 'Clothes'), 'shoes': ('靴', 'Shoes'), 'sports': ('スポーツ', 'Sports'),
    'jewelry': ('アクセサリー', 'Accessories'), 'convenience': ('コンビニ', 'Convenience store'),
    'bank': ('銀行', 'Bank'), 'books': ('書店', 'Books'), 'ice_cream': ('アイス', 'Ice cream'),
    'cinema': ('映画館', 'Cinema'), 'video': ('レンタル', 'Rentals'), 'toys': ('雑貨', 'Goods'),
    'variety_store': ('雑貨', 'Goods'), 'mobile_phone': ('携帯', 'Phones'), 'travel_agency': ('旅行', 'Travel'),
    'bureau_de_change': ('両替', 'Exchange'), 'music': ('レコード', 'Records'), 'optician': ('メガネ', 'Glasses'),
    'furniture': ('家具', 'Furniture'), 'clinic': ('クリニック', 'Clinic'), 'beauty': ('ネイル', 'Nails'),
    'massage': ('マッサージ', 'Massage'), 'lottery': ('宝くじ', 'Lottery'), 'pawnbroker': ('質', 'Pawnshop'),
    'deli': ('惣菜', 'Deli'), 'ticket': ('チケット', 'Tickets'), 'printing': ('印刷', 'Printing'),
    'second_hand': ('リサイクル', 'Second-hand'), 'events_venue': ('イベント', 'Events'),
    'gambling': ('ゲーム', 'Games'), 'games': ('ゲーム', 'Games'), 'confectionery': ('菓子', 'Sweets'),
    'collector': ('コレクション', 'Collectibles'), 'atm': ('ATM', 'ATM'), 'police': ('交番', 'Police box'),
    'hardware': ('金物', 'Hardware'), 'money_lender': ('ローン', 'Loans'), 'hairdresser': ('美容室', 'Hair salon'),
    'cosmetics': ('コスメ', 'Cosmetics'), 'supermarket': ('スーパー', 'Supermarket'), 'computer': ('PC', 'Computers'),
    'hotel': ('ホテル', 'Hotel'), 'bicycle_rental': ('レンタサイクル', 'Bike rental'), 'model': ('模型', 'Models'),
    'gift': ('ギフト', 'Gifts'), 'anime': ('アニメ', 'Anime'), 'information': ('案内所', 'Information'),
}


def generic(poi):
    name = poi.get('name', '')
    if poi.get('kind') in ('restaurant', 'fast_food', 'pub', 'bar', 'deli'):
        for pat, jp, en in BY_NAME:
            if re.search(pat, name):
                return jp, en
    return BY_KIND.get(poi.get('kind'), (None, None))


DROP_BUILDINGS = {'w551944268', 'w671085515'}  # 109's entrance canopy; the triangle in 109's notch (part of 109)


DROP_BUILDINGS = {'w551944268', 'w671085515'}  # 109's entrance canopy; the triangle in 109's notch (part of 109)


def main(path):
    scene = json.load(open(path, encoding='utf-8'))
    kept, dropped, generic_n = [], 0, 0
    for poi in scene.get('pois', []):
        if poi.get('kind') in NOT_SHOPS:
            dropped += 1
            continue
        if not poi.get('name'):
            jp, en = generic(poi)
            if not jp:
                dropped += 1
                continue
            poi = {**poi, 'name': jp, 'en': en}
            generic_n += 1
        kept.append(poi)
    scene['pois'] = kept
    # map shapes the hand-built landmarks replace: Shibuya 109's round entrance canopy (an OSM building=roof with no
    # height, which would stand as a second, stubby cylinder) and the small triangle mapped in its notch
    scene['buildings'] = [b for b in scene.get('buildings', []) if b.get('id') not in DROP_BUILDINGS]
    json.dump(scene, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'signs: {len(kept)} shops signed ({len(kept) - generic_n} with their real name), {dropped} dropped')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'work/scene.json')
