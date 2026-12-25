import type { GeoPhoto } from './geo-photo-policy';

/** Source photographs individually inspected on 2026-12-01.
 * Covers every named map marker, mountain entry and featured-poem place.
 * Primary comes first; the source URL hash identifies the bundled JPEG.
 */
export const GEO_PHOTO_CATALOG: Readonly<Record<string, readonly Omit<GeoPhoto, 'id'>[]>> = {
  'gusu-suzhou': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/d0e55356d0974366ba01f5679f944e4e',
      source: 'amap',
      caption: '苏州古城 · 平江路水巷与沿河民居',
      pageUrl: 'https://www.amap.com/detail/B0FFG6OTD5',
      poiName: '平江路',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/45e2f18b552c02c91a1ffa8c47c199b6',
      source: 'amap',
      caption: '苏州古城 · 平江路古桥与河道',
      pageUrl: 'https://www.amap.com/detail/B0FFG6OTD5',
      poiName: '平江路',
      review: 'human',
    },
  ],
  'hanshan-temple': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/466c3783113718e157b3f3876fab1fd1',
      source: 'amap',
      caption: '寒山寺 · 寺院与佛塔',
      pageUrl: 'https://www.amap.com/detail/B020001C0E',
      poiName: '寒山寺',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/ab02d6e508f2e4e59213947d3d0034cd',
      source: 'amap',
      caption: '寒山寺 · 钟楼与院落',
      pageUrl: 'https://www.amap.com/detail/B020001C0E',
      poiName: '寒山寺',
      review: 'human',
    },
  ],
  fengqiao: [
    {
      imageUrl:
        'https://aos-comment.amap.com/B00190ZFQH/comment/content_media_external_file_1000003200_ss__1763395916561_04629398.jpg',
      source: 'amap',
      caption: '苏州枫桥 · 古桥与河道',
      pageUrl: 'https://www.amap.com/detail/B00190ZFQH',
      poiName: '枫桥',
      review: 'human',
    },
  ],
  'xiangyang-lumen:鹿门山': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/9d00307bc7541cf9ce3b9ce0fc15fbdf',
      source: 'amap',
      caption: '鹿门山 · 山林远景',
      pageUrl: 'https://www.amap.com/detail/B02C6006D7',
      poiName: '鹿门山',
      review: 'human',
    },
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/68482375487a400d0000002978760927?type=pic',
      source: 'amap',
      caption: '鹿门山 · 望江亭远眺群山',
      pageUrl: 'https://www.amap.com/detail/B0KKHC5ZVL',
      poiName: '望江亭',
      review: 'human',
    },
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/4e88068833a796f80000002978930201?type=pic',
      source: 'amap',
      caption: '鹿门山 · 林海与山脊',
      pageUrl: 'https://www.amap.com/detail/B0KKHC5ZVL',
      poiName: '望江亭',
      review: 'human',
    },
  ],
  yangguan: [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/13c5072d2ebc58ca38b0fd2e96876c89',
      source: 'amap',
      caption: '阳关遗址 · 烽燧与荒漠地貌',
      pageUrl: 'https://www.amap.com/detail/B03A90086B',
      poiName: '阳关玉门关旅游区(阳关)',
      review: 'human',
    },
  ],
  'baidi-city': [
    {
      source: 'amap',
      caption: '白帝城 · 临江山城与瞿塘峡',
      pageUrl:
        'https://www.amap.com/search?query=%E7%99%BD%E5%B8%9D%E5%9F%8E%E9%A3%8E%E6%99%AF%E5%8C%BA',
      imageUrl: 'http://store.is.autonavi.com/showpic/106a49f6a16fee74c9efd79336da8961',
      poiName: '白帝城风景区',
      review: 'human',
    },
    {
      source: 'amap',
      caption: '白帝城 · 山城与廊桥',
      pageUrl:
        'https://www.amap.com/search?query=%E7%99%BD%E5%B8%9D%E5%9F%8E%C2%B7%E7%9E%BF%E5%A1%98%E5%B3%A1%E6%99%AF%E5%8C%BA',
      imageUrl: 'http://store.is.autonavi.com/showpic/759aab3fc10b2f78678d40d6c4c10bde',
      poiName: '白帝城·瞿塘峡景区',
      review: 'human',
    },
  ],
  'guilin-lijiang': [
    {
      source: 'amap',
      caption: '漓江 · 江流与喀斯特峰林',
      pageUrl:
        'https://www.amap.com/search?query=%E9%98%B3%E6%9C%94%E6%BC%93%E6%B1%9F%E6%99%AF%E5%8C%BA',
      imageUrl: 'http://store.is.autonavi.com/showpic/22de95d6d678c5530de788a425d15399',
      poiName: '阳朔漓江景区',
      review: 'human',
    },
    {
      source: 'amap',
      caption: '漓江 · 江岸峰林与舟影',
      pageUrl:
        'https://www.amap.com/search?query=%E9%98%B3%E6%9C%94%E6%BC%93%E6%B1%9F%E6%99%AF%E5%8C%BA',
      imageUrl: 'http://store.is.autonavi.com/showpic/5261c7f7947c298eb2fc689f5f732aa4',
      poiName: '阳朔漓江景区',
      review: 'human',
    },
  ],
  qinhuai: [
    {
      source: 'amap',
      caption: '秦淮河 · 河道与沿岸传统建筑',
      pageUrl: 'https://www.amap.com/search?query=%E5%8D%97%E4%BA%AC%E5%A4%AB%E5%AD%90%E5%BA%99',
      imageUrl: 'http://store.is.autonavi.com/showpic/d7376c3ebfc72313f868c4674f0c10ca',
      poiName: '南京夫子庙',
      review: 'human',
    },
  ],
  'jinling-nanjing': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/e94ea08e141c471b51e6c013251de283',
      source: 'amap',
      caption: '金陵 · 南京古城墙与城郭',
      pageUrl: 'https://www.amap.com/detail/B00190AMPR',
      poiName: '中华门',
      review: 'human',
    },
  ],
  'guangling-yangzhou': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0KU4AV6HF/comment/content_media_external_file_24470_ss__1749381889143_68014526.jpg',
      source: 'amap',
      caption: '广陵 · 扬州东关街古城风貌',
      pageUrl: 'https://www.amap.com/detail/B0KU4AV6HF',
      poiName: '东关街',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/26b54e6e9a80e1d5d2dbbbf986f8a3b2',
      source: 'amap',
      caption: '广陵 · 扬州东关街古城风貌',
      pageUrl: 'https://www.amap.com/detail/B02021604C',
      poiName: '扬州东关街',
      review: 'human',
    },
  ],
  'jingkou-zhenjiang': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0KU4ZZ5E5/comment/6983902B_0324_4D54_9E57_868A47FD6312_L0_001_1500_200_1765360472168_90760605.jpg',
      source: 'amap',
      caption: '京口 · 镇江西津渡历史街区',
      pageUrl: 'https://www.amap.com/detail/B0KU4ZZ5E5',
      poiName: '西津渡',
      review: 'human',
    },
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/e6d8c709743124920000000981526876?type=pic',
      source: 'amap',
      caption: '京口 · 镇江西津渡历史街区',
      pageUrl: 'https://www.amap.com/detail/B0L22S0GF1',
      poiName: '西津渡',
      review: 'human',
    },
  ],
  'hangzhou-xihu': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/d7a717ff724702f42595f6a3f09c6aba',
      source: 'amap',
      caption: '杭州西湖 · 湖面与远山',
      pageUrl: 'https://www.amap.com/detail/B023B13L9M',
      poiName: '杭州西湖风景名胜区',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/c2e01bcb710be83244954c6a0f3b2bea',
      source: 'amap',
      caption: '杭州西湖 · 湖面与远山',
      pageUrl: 'https://www.amap.com/detail/B023B05MLT',
      poiName: '杭州西湖风景名胜区-湖滨公园',
      review: 'human',
    },
  ],
  'shaoxing-kuaiji': [
    {
      imageUrl:
        'https://aos-comment.amap.com/BZA1QT00IT/comment/3e51f583b6433013b6c91ffb07934feb_2048_2048_80.jpg',
      source: 'amap',
      caption: '会稽 · 绍兴八字桥与古城水巷',
      pageUrl: 'https://www.amap.com/detail/BZA1QT00IT',
      poiName: '八字桥直街',
      review: 'human',
    },
    {
      imageUrl:
        'https://aos-comment.amap.com/BZA1QT00IT/comment/cb59394612fbb9bdc20dbc3bde2e5c4a_2048_2048_80.jpg',
      source: 'amap',
      caption: '会稽 · 绍兴八字桥与古城水巷',
      pageUrl: 'https://www.amap.com/detail/BZA1QT00IT',
      poiName: '八字桥直街',
      review: 'human',
    },
  ],
  'xuancheng-jingting': [
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/4aa7bc39d521da520000002351562924?type=pic',
      source: 'amap',
      caption: '敬亭山 · 山林远景',
      pageUrl: 'https://www.amap.com/detail/B0HDXHA58U',
      poiName: '敬亭山',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/cafba9ffdebf24754ba7bffa7328290e',
      source: 'amap',
      caption: '敬亭山 · 山林远景',
      pageUrl: 'https://www.amap.com/detail/B023300B8J',
      poiName: '敬亭山',
      review: 'human',
    },
  ],
  'caishi-niuzhu': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/84afb182bbae82b5e1398b008dc084c8',
      source: 'amap',
      caption: '采石矶 · 江岸山矶',
      pageUrl: 'https://www.amap.com/detail/B022B002B3',
      poiName: '采石矶景区',
      review: 'human',
    },
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/1f5e6397beb100b30000009413310936?type=pic',
      source: 'amap',
      caption: '采石矶 · 江岸山矶',
      pageUrl: 'https://www.amap.com/detail/B0FFLMCBB2',
      poiName: '采石矶风景区-沿江栈道',
      review: 'human',
    },
  ],
  'chuzhou-zuiweng': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/70b2c9e34e4e79f9180a8ffec2c58733',
      source: 'amap',
      caption: '琅琊山 · 山林与古迹',
      pageUrl: 'https://www.amap.com/detail/B02260QGIF',
      poiName: '琅琊山',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/6b69d51c52a1a5d945d6c8de7316b7ce',
      source: 'amap',
      caption: '琅琊山 · 山林与古迹',
      pageUrl: 'https://www.amap.com/detail/B0FFF5TWX9',
      poiName: '琅琊山景区',
      review: 'human',
    },
  ],
  'jiangling-jingzhou': [
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/59412f6da77cc9000000001380178017?type=pic',
      source: 'amap',
      caption: '江陵 · 荆州古城墙与护城河',
      pageUrl: 'https://www.amap.com/detail/B0FFGSYW8Y',
      poiName: '荆州古城墙',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/221ce10b7a3699c190423210b302a911',
      source: 'amap',
      caption: '江陵 · 荆州古城墙与护城河',
      pageUrl: 'https://www.amap.com/detail/B02CC01V6N',
      poiName: '荆州古城历史文化旅游区',
      review: 'human',
    },
  ],
  'wushan-three-gorges': [
    {
      imageUrl:
        'http://aos-cdn-image.amap.com/sns/ugccomment/590fdd3c-d776-4a93-8fc7-adfc0dda5c38.jpg',
      source: 'amap',
      caption: '巫山三峡 · 巫峡江流与两岸山峰',
      pageUrl: 'https://www.amap.com/detail/B0HGC7I4I2',
      poiName: '巫峡',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/c0e9f0086a830a43303a5bc914d31fc2',
      source: 'amap',
      caption: '巫山三峡 · 巫峡江流与两岸山峰',
      pageUrl: 'https://www.amap.com/detail/B0FFL1I59X',
      poiName: '巫峡神女景区',
      review: 'human',
    },
  ],
  'xiangyang-lumen': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/d96a0840ac341a1048b00cdae0048e93',
      source: 'amap',
      caption: '襄阳 · 古城墙与城楼',
      pageUrl: 'https://www.amap.com/detail/B0FFKAYBE7',
      poiName: '襄阳古城',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/17d66a258ce4f4ff124d4fa38d5263ce',
      source: 'amap',
      caption: '襄阳 · 古城墙与城楼',
      pageUrl: 'https://www.amap.com/detail/B0FFKAYBE7',
      poiName: '襄阳古城',
      review: 'human',
    },
  ],
  'yellow-crane-tower': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/c7998c0d9c0515c8c78143cdf7617c12',
      source: 'amap',
      caption: '黄鹤楼 · 楼阁与江城',
      pageUrl: 'https://www.amap.com/detail/B001B0I4K0',
      poiName: '黄鹤楼',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/916ce2fc4fb250131e44ebd56c888fbf',
      source: 'amap',
      caption: '黄鹤楼 · 楼阁与江城',
      pageUrl: 'https://www.amap.com/detail/B001B0I4K0',
      poiName: '黄鹤楼',
      review: 'human',
    },
  ],
  chibi: [
    {
      imageUrl:
        'https://aos-comment.amap.com/B02C90OEVE/headerImg/93b12373053c7082f21506cb128af38d_2048_2048_80.jpg',
      source: 'amap',
      caption: '东坡赤壁 · 黄州赤壁山矶与江岸',
      pageUrl: 'https://www.amap.com/detail/B02C90OEVE',
      poiName: '东坡赤壁',
      review: 'human',
    },
  ],
  'dongting-yueyang': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/f4d8ab3f306b6c51f98bafcde9e48eb8',
      source: 'amap',
      caption: '洞庭湖岳阳楼 · 楼阁与湖景',
      pageUrl: 'https://www.amap.com/detail/B02DA01LQV',
      poiName: '岳阳楼景区',
      review: 'human',
    },
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/3735183b91ab852b0000007196666302?type=pic',
      source: 'amap',
      caption: '洞庭湖岳阳楼 · 楼阁与湖景',
      pageUrl: 'https://www.amap.com/detail/B0HD7SNJEQ',
      poiName: '岳阳楼',
      review: 'human',
    },
  ],
  'changsha-xiaoxiang': [
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/6b9e4cac4a0f64cf0000009395166111?type=pic',
      source: 'amap',
      caption: '潇湘长沙 · 湘江与橘子洲',
      pageUrl: 'https://www.amap.com/detail/B0G3AACD5T',
      poiName: '橘子洲头',
      review: 'human',
    },
  ],
  'lushan-jiujiang': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0FFGXCBYB/comment/content_media_external_file_1000017990_ss__1769210757307_51117152.jpg',
      source: 'amap',
      caption: '庐山 · 五老峰山景',
      pageUrl: 'https://www.amap.com/detail/B0FFGXCBYB',
      poiName: '五老峰',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/9fa727c7c973d655e990a2e5cafad415',
      source: 'amap',
      caption: '庐山 · 五老峰山景',
      pageUrl: 'https://www.amap.com/detail/B031802LSE',
      poiName: '庐山国家级旅游风景名胜区-五老峰景区',
      review: 'human',
    },
  ],
  'tengwang-pavilion': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/d8e1a942570fd1f27a600cde8eb7feb4',
      source: 'amap',
      caption: '滕王阁 · 楼阁与赣江',
      pageUrl: 'https://www.amap.com/detail/B0HBN5WS9U',
      poiName: '寻梦滕王阁',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/38e62fd572d642c9eedf5dd117109f36',
      source: 'amap',
      caption: '滕王阁 · 楼阁与赣江',
      pageUrl: 'https://www.amap.com/detail/B031701YGL',
      poiName: '滕王阁',
      review: 'human',
    },
  ],
  'chengdu-caotang': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/afa4c7dfa19bb60e18618913136bda7d',
      source: 'amap',
      caption: '成都锦官城 · 杜甫草堂园林',
      pageUrl: 'https://www.amap.com/detail/B001C06EMZ',
      poiName: '成都杜甫草堂博物馆',
      review: 'human',
    },
    {
      imageUrl:
        'https://aos-comment.amap.com/B0FFFDTX6F/comment/content_media_external_images_media_1000121483_ss__1728735051861_91468803.jpg',
      source: 'amap',
      caption: '成都锦官城 · 杜甫草堂园林',
      pageUrl: 'https://www.amap.com/detail/B0FFFDTX6F',
      poiName: '杜甫草堂-杜陵村',
      review: 'human',
    },
  ],
  'emei-mountain': [
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/2b4b936ad27e3f99604578dc80359e72',
      source: 'amap',
      caption: '峨眉山 · 金顶与云海山峦',
      pageUrl: 'https://www.amap.com/detail/B03410P0A3',
      poiName: '峨眉山-金顶',
      review: 'human',
    },
  ],
  'shudao-jianmen': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/971200b4e407455f1019093d0cefbc29',
      source: 'amap',
      caption: '剑门关 · 关隘与险峻山壁',
      pageUrl: 'https://www.amap.com/detail/B0347002XO',
      poiName: '剑门关国家森林公园',
      review: 'human',
    },
    {
      imageUrl:
        'https://aos-comment.amap.com/B0347002XO/headerImg/ebbdf7452e3d5157e18ba7d4f6842675_2048_2048_80.jpg',
      source: 'amap',
      caption: '剑门关 · 关隘与险峻山壁',
      pageUrl: 'https://www.amap.com/detail/B0347002XO',
      poiName: '剑门关国家森林公园',
      review: 'human',
    },
  ],
  'changan-xian': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/2e1e31967ad8581b8721203e322980cf',
      source: 'amap',
      caption: '长安 · 西安古城墙',
      pageUrl: 'https://www.amap.com/detail/B001D0WP6V',
      poiName: '西安城墙',
      review: 'human',
    },
  ],
  'weicheng-xianyang': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0FFIN9NP0/comment/20260303-85900321c9d1819fe2c1cccc-1uYS5kS63Ro6ilGRcTaAlw.jpg',
      source: 'amap',
      caption: '渭城 · 咸阳古渡与渭河',
      pageUrl: 'https://www.amap.com/detail/B0FFIN9NP0',
      poiName: '咸阳古渡廊桥',
      review: 'human',
    },
  ],
  'zhongnan-mountain': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/34aecef982bc3000dacd47f86297d912',
      source: 'amap',
      caption: '终南山 · 南五台群峰',
      pageUrl: 'https://www.amap.com/detail/B0FFF9O51K',
      poiName: '终南山南五台景区',
      review: 'human',
    },
    {
      imageUrl:
        'https://aos-comment.amap.com/B0K6L5IBGI/comment/80005E58_1C21_45D3_B71E_2D32B2A857DB_L0_001_1500_200_1767319994778_37868067.jpg',
      source: 'amap',
      caption: '终南山 · 南五台群峰',
      pageUrl: 'https://www.amap.com/detail/B0K6L5IBGI',
      poiName: '终南山·南五台不老松',
      review: 'human',
    },
  ],
  huashan: [
    {
      imageUrl:
        'https://aos-comment.amap.com/default_poi/comment/0379c0fb231ee30306cedffeaac7c426_2048_2048_80.jpg',
      source: 'amap',
      caption: '华山 · 奇峰与峭壁',
      pageUrl: 'https://www.amap.com/detail/B0FFFHVSAX',
      poiName: '华山西峰',
      review: 'human',
    },
  ],
  'guanqu-tower': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/1190665b8d5fe289aaef804572fce034',
      source: 'amap',
      caption: '鹳雀楼 · 楼阁全景',
      pageUrl: 'https://www.amap.com/detail/B01670MEHA',
      poiName: '鹳雀楼',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/045850c88628f05ad38bdf3e9e7d8be9',
      source: 'amap',
      caption: '鹳雀楼 · 楼阁全景',
      pageUrl: 'https://www.amap.com/detail/B01670MEHA',
      poiName: '鹳雀楼',
      review: 'human',
    },
  ],
  luoyang: [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/7107807455eccc1a4099f5f57513ba96',
      source: 'amap',
      caption: '洛阳 · 丽景门与古城街巷',
      pageUrl: 'https://www.amap.com/detail/B017B02MM7',
      poiName: '丽景门景区',
      review: 'human',
    },
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/194b76eddf2e8e810000004815364321?type=pic',
      source: 'amap',
      caption: '洛阳 · 丽景门与古城街巷',
      pageUrl: 'https://www.amap.com/detail/B0MG41YREE',
      poiName: '丽景门景区-城楼观景台',
      review: 'human',
    },
  ],
  'bianliang-kaifeng': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/49aad1ca5e17a5e21d891e43623e7a38',
      source: 'amap',
      caption: '汴京 · 开封龙亭与古都风貌',
      pageUrl: 'https://www.amap.com/detail/B017A00B51',
      poiName: '龙亭景区',
      review: 'human',
    },
  ],
  taishan: [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/80bd4ae70a903352355b2ab90429f3fe',
      source: 'amap',
      caption: '泰山 · 岱顶与群山',
      pageUrl: 'https://www.amap.com/detail/B021A00CC6',
      poiName: '泰山风景名胜区-玉皇顶',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/e49234126d4ff48d3f1c53713affd6e8',
      source: 'amap',
      caption: '泰山 · 岱顶与群山',
      pageUrl: 'https://www.amap.com/detail/B021A01HBT',
      poiName: '泰山风景名胜区',
      review: 'human',
    },
  ],
  'liangzhou-wuwei': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B078F13O06/comment/content_media_external_images_media_1000265488_ss__1760677827944_82850089.jpg',
      source: 'amap',
      caption: '凉州 · 武威城楼与古城风貌',
      pageUrl: 'https://www.amap.com/detail/B078F13O06',
      poiName: '南城门广场',
      review: 'human',
    },
  ],
  yumenguan: [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0FFI2CJXT/comment/2180ef54c517f03b71eede922dacd8b6_2048_2048_80.jpg',
      source: 'amap',
      caption: '玉门关 · 小方盘城遗址与戈壁',
      pageUrl: 'https://www.amap.com/detail/B0FFI2CJXT',
      poiName: '玉门关小方盘城遗址',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/15d364412b38c7948448865eca232d67',
      source: 'amap',
      caption: '玉门关 · 小方盘城遗址与戈壁',
      pageUrl: 'https://www.amap.com/detail/B0FFJ3WP8U',
      poiName: '玉门关遗址陈列展览馆',
      review: 'human',
    },
  ],
  'juyan-frontier': [
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/9d8596cdaca1bb9d5cb54779f2bf822d',
      source: 'amap',
      caption: '居延地区 · 额济纳居延海湿地',
      pageUrl: 'https://www.amap.com/detail/B0FFIP0NRQ',
      poiName: '居延海',
      review: 'human',
    },
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/67d8c6310a698566304dffecd80feac4',
      source: 'amap',
      caption: '居延地区 · 额济纳居延海湿地',
      pageUrl: 'https://www.amap.com/detail/B0KUFCYNHN',
      poiName: '居延海景区-二号观景台',
      review: 'human',
    },
  ],
  'luntai-xinjiang': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B03E400E1E/comment/content_media_external_file_1000049629_ss__1767022834570_67412815.jpg',
      source: 'amap',
      caption: '轮台 · 塔里木河与胡杨林',
      pageUrl: 'https://www.amap.com/detail/B03E400E1E',
      poiName: '塔里木胡杨林公园',
      review: 'human',
    },
  ],
  'guangzhou-lingnan': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0HROBIVY7/comment/content_media_external_images_media_49711_ss__1727676279197_41072644.jpg',
      source: 'amap',
      caption: '岭南广州 · 荔枝湾水道与西关民居',
      pageUrl: 'https://www.amap.com/detail/B0HROBIVY7',
      poiName: '荔枝湾游船',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/200a6cece287d41dc5281ae299e0aa11',
      source: 'amap',
      caption: '岭南广州 · 荔枝湾水道与西关民居',
      pageUrl: 'https://www.amap.com/detail/B00141PT14',
      poiName: '荔枝湾',
      review: 'human',
    },
  ],
  'luntai-xinjiang:天山': [
    {
      imageUrl: 'https://store.is.autonavi.com/showpic/38e74c910a18e4110000002972730368?type=pic',
      source: 'amap',
      caption: '天山 · 博格达雪峰与天池',
      pageUrl: 'https://www.amap.com/detail/B03E20MAQJ',
      poiName: '天山天池风景区-壹池观',
      review: 'human',
    },
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/88fc405ea55a9935ab1818fdb5473086',
      source: 'amap',
      caption: '天山 · 博格达雪峰与天池',
      pageUrl: 'https://www.amap.com/detail/B03E20M4SC',
      poiName: '天山天池风景区(暂停开放)',
      review: 'human',
    },
  ],
  'liangzhou-wuwei:祁连山': [
    {
      imageUrl:
        'http://aos-cdn-image.amap.com/sns/ugccomment/53f74716-631e-4734-aead-fb8295fc79d2.jpg',
      source: 'amap',
      caption: '祁连山 · 卓尔山远眺山脉',
      pageUrl: 'https://www.amap.com/detail/B03CA0LP46',
      poiName: '卓尔山风景区',
      review: 'human',
    },
  ],
  '太行山|山西/河北/河南交界太行山脉': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/6c63c934ecf979b7f0103306cd2585fd',
      source: 'amap',
      caption: '太行山 · 绝壁与峡谷',
      pageUrl: 'https://www.amap.com/detail/B017400CBC',
      poiName: '太行大峡谷风景区王相岩',
      review: 'human',
    },
    {
      imageUrl:
        'https://aos-comment.amap.com/B0FFIACNLW/headerImg/4b2721dde34d3995ff7e8213c43dcacb_2048_2048_80.jpg',
      source: 'amap',
      caption: '太行山 · 绝壁与峡谷',
      pageUrl: 'https://www.amap.com/detail/B0FFIACNLW',
      poiName: '太行大峡谷石碑',
      review: 'human',
    },
  ],
  'juyan-frontier:塞上长河': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/e502ebf48170573cd50a350b6be52dc4',
      source: 'amap',
      caption: '塞上长河 · 中卫沙坡头黄河实景（诗中长河意象参考）',
      pageUrl: 'https://www.amap.com/detail/B07A10048L',
      poiName: '沙坡头旅游景区',
      review: 'human',
    },
  ],
  'lushan-xianglu': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0318033T1/comment/content_media_external_file_1000044430_ss__1763143071763_99128881.jpg',
      source: 'amap',
      caption: '庐山 · 秀峰香炉峰山景',
      pageUrl: 'https://www.amap.com/detail/B0318033T1',
      poiName: '香炉峰',
      review: 'human',
    },
  ],
  'yinshan-frontier': [
    {
      imageUrl:
        'https://aos-comment.amap.com/B0GR5L4IOE/comment/content_media_external_file_3491_1766215459910_84470156.jpg',
      source: 'amap',
      caption: '阴山 · 大青山山脉',
      pageUrl: 'https://www.amap.com/detail/B0GR5L4IOE',
      poiName: '大青山',
      review: 'human',
    },
    {
      imageUrl:
        'https://aos-comment.amap.com/B0G0P7E8P0/comment/content_media_external_file_6325_ss__1756777012973_95954193.jpg',
      source: 'amap',
      caption: '阴山 · 大青山山脉',
      pageUrl: 'https://www.amap.com/detail/B0G0P7E8P0',
      poiName: '大青山',
      review: 'human',
    },
  ],
  'youzhou-beijing': [
    {
      imageUrl:
        'https://aos-comment.amap.com/default_poi/comment/902f73e20426560a77a13b4d2c4d4a63_2048_2048_80.jpg',
      source: 'amap',
      caption: '幽州（今北京）· 明城墙遗址实景',
      pageUrl: 'https://www.amap.com/detail/B000A84ZKL',
      poiName: '北京明城墙遗址公园-蟠桃宫',
      review: 'human',
    },
  ],
  'tianmu-mountain': [
    {
      imageUrl: 'http://store.is.autonavi.com/showpic/ef35374ef8659a450be4b430c06c17ff',
      source: 'amap',
      caption: '天姥山 · 山间古驿道与山林',
      pageUrl: 'https://www.amap.com/detail/B0FFHD4FCY',
      poiName: '绍兴古驿道',
      review: 'human',
    },
  ],
  'liuzhou-liujiang': [
    {
      imageUrl: 'https://imagepphcloud.thepaper.cn/pph/image/221/255/116.jpg',
      source: 'news',
      caption: '柳江碧水 · 文惠桥与两岸青山',
      pageUrl: 'https://m.thepaper.cn/baijiahao_20363835',
      poiName: '柳州柳江文惠桥',
      review: 'human',
    },
  ],
  'yongzhou-xiaoshui': [
    {
      imageUrl: 'https://n.sinaimg.cn/sinacn22/67/w1001h666/20180523/75b5-haysvix4400262.jpg',
      source: 'news',
      caption: '永州潇水 · 蘋岛绿洲与潇湘合流',
      pageUrl: 'https://k.sina.cn/article_2419343741_p9034417d02700ah5f.html',
      poiName: '永州零陵蘋岛',
      review: 'human',
    },
  ],
};

/** Aliases mapping secondary municipal/nearby keys to their curated regional landmark gallery. */
export const GEO_PHOTO_ALIASES: Readonly<Record<string, string>> = {
  'hangzhou-city': 'hangzhou-xihu',
  'xuancheng-city': 'xuancheng-jingting',
  'chuzhou-city': 'chuzhou-zuiweng',
  'jiujiang-city': 'lushan-jiujiang',
  'jiangxia-city': 'yellow-crane-tower',
  'huizhou-city': 'guangzhou-lingnan',
  'danzhou-city': 'guangzhou-lingnan',
  'chaozhou-city': 'guangzhou-lingnan',
  'dangtu-city': 'caishi-niuzhu',
  'meishan-city': 'chengdu-caotang',
  'nanchang-city': 'tengwang-pavilion',
  'fengjie-city': 'baidi-city',
  'yueyang-city': 'dongting-yueyang',
  'lumen-mountain': 'xiangyang-lumen:鹿门山',
  'tianmen-mountain': 'caishi-niuzhu',
  'huangzhou-city': 'chibi',
  'guilin-city': 'guilin-lijiang',
  'dunhuang-city': 'yumenguan',
  'leshan-city': 'emei-mountain',
  '天山|新疆维吾尔自治区天山山脉': 'luntai-xinjiang:天山',
  '祁连山|甘肃/青海交界祁连山脉': 'liangzhou-wuwei:祁连山',
  '秦岭|陕西省秦岭终南山': 'zhongnan-mountain',
};

export function lookupCuratedGeoPhotos(key: string): readonly Omit<GeoPhoto, 'id'>[] {
  const direct = GEO_PHOTO_CATALOG[key];
  if (direct?.length) return direct;
  const aliased = GEO_PHOTO_ALIASES[key];
  if (aliased && GEO_PHOTO_CATALOG[aliased]?.length) return GEO_PHOTO_CATALOG[aliased];
  const nearby = key.match(/^nearby-(.+)-[^-]+$/u);
  if (nearby) {
    const parentKey = GEO_PHOTO_ALIASES[nearby[1]] ?? nearby[1];
    if (GEO_PHOTO_CATALOG[parentKey]?.length) return GEO_PHOTO_CATALOG[parentKey];
  }
  return [];
}
