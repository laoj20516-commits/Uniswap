import { useEffect, useRef, useState } from 'react'

export const useInView = () => {
  const ref = useRef<any>()
  const [inView, setInView] = useState(false)

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return undefined
    }
    const node = ref.current
    if (!node) {
      return undefined
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.length) {
          return
        }
        const [firstEntry] = entries
        if (firstEntry.isIntersecting) {
          setInView(true)
        }
      },
      {
        threshold: 0.25,
      },
    )

    io.observe(node)

    return () => {
      io.disconnect()
    }
  }, [ref])

  return { ref, inView }
}
