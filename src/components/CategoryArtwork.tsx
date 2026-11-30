import { useState, type ReactNode } from 'react'
import { Image, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native'

const marketplace = require('../../assets/helpy/categories/marketplace.png')
const pets = require('../../assets/helpy/categories/pet-services.png')
const deliveries = require('../../assets/helpy/categories/mandoob.png')
const salon = require('../../assets/helpy/categories/salon-and-spa.png')
const artworkByName: Record<string, ImageSourcePropType> = {
  'home services': require('../../assets/helpy/categories/home-services.png'),
  'health care': require('../../assets/helpy/categories/health-care.png'),
  education: require('../../assets/helpy/categories/education.png'),
  digital: require('../../assets/helpy/categories/digital.png'),
  'market place': marketplace,
  marketplace,
  'car services': require('../../assets/helpy/categories/car-services.png'),
  'pet services': pets,
  pets,
  mandoob: deliveries,
  deliveries,
  laundry: require('../../assets/helpy/categories/laundry.png'),
  'salon & spa': salon,
  'salon and spa': salon,
}

export function CategoryArtwork({ name, image, style, fallback }: {
  name: string
  image?: string
  style: StyleProp<ImageStyle>
  fallback?: ReactNode
}) {
  const [failedImage, setFailedImage] = useState<string>()
  const key = name.trim().toLowerCase().replace(/\s+/g, ' ')
  const bundled = Object.hasOwn(artworkByName, key) ? artworkByName[key] : undefined
  const remote = image && image !== failedImage && !/\/default-image\./i.test(image) ? image : undefined
  const source = bundled ?? (remote ? { uri: remote } : undefined)

  return source ? <Image
    source={source}
    style={style}
    resizeMode="contain"
    accessible={false}
    onError={remote && !bundled ? () => setFailedImage(remote) : undefined}
  /> : fallback ?? null
}
